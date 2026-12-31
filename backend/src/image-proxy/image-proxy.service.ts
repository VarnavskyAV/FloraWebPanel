import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KinopoiskSettingsService } from '../kinopoisk/kinopoisk-settings.service';

export const KINOPOISK_SOURCE_ORIGIN = 'https://kinopoiskapiunofficial.tech';
export const YANDEX_AVATARS_ORIGIN = 'https://avatars.mds.yandex.net';

const MAX_REDIRECTS = 5;
const DEFAULT_CACHE_CONTROL = 'public, max-age=2592000, immutable';
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

/** Поля, в которых публичный API/админка возвращают ссылки на постеры. */
export const PROXIED_IMAGE_FIELDS = new Set([
  'posterUrl',
  'posterUrlPreview',
  'coverUrl',
  'logoUrl',
]);

/**
 * Сырые/служебные поддеревья не переписываем: raw_json должен оставаться «как из источника»,
 * import-log.payload — как пришёл, metadata/attributes — произвольные данные администратора.
 */
const SKIPPED_SUBTREES = new Set([
  'rawJson',
  'raw',
  'payload',
  'metadata',
  'attributes',
  'floraProfileRaw',
]);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface FetchedProxiedImage {
  buffer: Buffer;
  contentType: string;
  sourceUrl: string;
}

@Injectable()
export class ImageProxyService {
  private readonly maxBytes: number;
  private readonly timeoutMs: number;
  /** Вынесено в поле, чтобы unit-тесты могли подменить fetch без реальной сети. */
  protected fetchImpl: typeof fetch = (input, init) => fetch(input, init);

  constructor(
    private readonly config: ConfigService,
    private readonly settings: KinopoiskSettingsService,
  ) {
    this.maxBytes = this.config.get<number>('imageProxy.maxBytes') ?? 15 * 1024 * 1024;
    this.timeoutMs = this.config.get<number>('imageProxy.timeoutMs') ?? 8000;
  }

  cacheControl(): string {
    return DEFAULT_CACHE_CONTROL;
  }

  /**
   * Переписывает URL источника на публичный origin прокси.
   *  - https://kinopoiskapiunofficial.tech/images/posters/kp/666.jpg
   *      → https://api.dispatcherio.ru/images/posters/kp/666.jpg
   *  - https://avatars.mds.yandex.net/get-kinopoisk-image/...
   *      → https://api.dispatcherio.ru/get-kinopoisk-image/...
   * Прочие URL (MinIO, внешние постеры, уже проксированные) не трогаются.
   */
  rewriteUrl(value: string, baseUrl: string): string {
    if (typeof value !== 'string' || !value.trim()) return value;
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      return value;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return value;
    const base = baseUrl.replace(/\/+$/, '');

    if (parsed.hostname === 'kinopoiskapiunofficial.tech' && parsed.pathname.startsWith('/images/')) {
      return `${base}${parsed.pathname}${parsed.search}`;
    }
    if (this.isYandexImageHost(parsed.hostname) && parsed.pathname.startsWith('/get-kinopoisk-image/')) {
      return `${base}${parsed.pathname}${parsed.search}`;
    }
    return value;
  }

  /**
   * Обратное преобразование для ручного PATCH: админка получает уже проксированные URL,
   * но в БД должны храниться исходные адреса источника, чтобы смена origin не ломала карточки.
   */
  async toSourceUrl(value: string | null | undefined): Promise<string | null | undefined> {
    if (value === null || value === undefined || !value.trim()) return value;
    const settings = await this.settings.getEffective();
    let parsed: URL;
    let base: URL;
    try {
      parsed = new URL(value);
      base = new URL(settings.imageProxyBaseUrl);
    } catch {
      return value;
    }
    if (parsed.origin !== base.origin) return value;
    if (parsed.pathname.startsWith('/images/')) {
      return `${KINOPOISK_SOURCE_ORIGIN}${parsed.pathname}${parsed.search}`;
    }
    if (parsed.pathname.startsWith('/get-kinopoisk-image/')) {
      return `${YANDEX_AVATARS_ORIGIN}${parsed.pathname}${parsed.search}`;
    }
    return value;
  }

  /** Преобразует тело JSON-ответа Nest (до сериализации), не затрагивая raw_json и служебные поля. */
  async rewriteResponse(data: unknown): Promise<unknown> {
    try {
      const settings = await this.settings.getEffective();
      if (!settings.imageProxyEnabled) return data;
      return this.rewriteValue(data, settings.imageProxyBaseUrl);
    } catch {
      // Fail-open: недоступность настроек не должна ломать все ответы API.
      return data;
    }
  }

  rewriteValue(value: unknown, baseUrl: string): unknown {
    if (Array.isArray(value)) return value.map((item) => this.rewriteValue(item, baseUrl));
    if (!this.isPlainObject(value)) return value;

    const result: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      if (SKIPPED_SUBTREES.has(key)) {
        result[key] = nested;
        continue;
      }
      if (typeof nested === 'string' && PROXIED_IMAGE_FIELDS.has(key)) {
        result[key] = this.rewriteUrl(nested, baseUrl);
        continue;
      }
      result[key] = this.rewriteValue(nested, baseUrl);
    }
    return result;
  }

  /**
   * Забирает изображение у разрешённого источника, вручную следует редиректам
   * (Kinopoisk → avatars.mds.yandex.net) и возвращает байты. Клиент никогда не видит upstream-адреса.
   *
   * publicPath — путь ПОСЛЕ /images/ (например, posters/kp/666.jpg) либо
   * get-kinopoisk-image/<...> для прямых ссылок Yandex.
   */
  async fetchImage(publicPath: string | string[]): Promise<FetchedProxiedImage> {
    const settings = await this.settings.getEffective();
    if (!settings.imageProxyEnabled) {
      throw new NotFoundException('Image proxy is disabled');
    }

    const segments = this.normalizeImagePath(publicPath);
    const isYandexPath = segments[0] === 'get-kinopoisk-image' && segments.length >= 2;
    const encodedPath = segments.map((segment) => encodeURIComponent(segment)).join('/');
    const upstream = new URL(
      isYandexPath ? `/${encodedPath}` : `/images/${encodedPath}`,
      isYandexPath ? YANDEX_AVATARS_ORIGIN : KINOPOISK_SOURCE_ORIGIN,
    );

    let current = upstream;
    for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
      let response: Response;
      try {
        response = await this.fetchImpl(current.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/gif,image/*;q=0.8',
            'User-Agent': 'FloraImageProxy/1.0',
          },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch {
        throw new BadGatewayException('Image upstream is unavailable');
      }

      if (REDIRECT_STATUSES.has(response.status)) {
        if (redirectCount === MAX_REDIRECTS) {
          await this.discardBody(response);
          throw new BadGatewayException('Image upstream returned too many redirects');
        }
        const location = response.headers.get('location');
        await this.discardBody(response);
        if (!location) {
          throw new BadGatewayException('Image upstream returned a redirect without Location');
        }
        let next: URL;
        try {
          next = new URL(location, current);
        } catch {
          throw new BadGatewayException('Image upstream returned an invalid redirect');
        }
        if (next.protocol !== 'https:' || !this.isAllowedUpstreamHost(next.hostname)) {
          throw new BadGatewayException('Image upstream redirected to a disallowed host');
        }
        current = next;
        continue;
      }

      return this.readImage(response, upstream.toString());
    }
    throw new BadGatewayException('Image upstream returned too many redirects');
  }

  private async readImage(response: Response, sourceUrl: string): Promise<FetchedProxiedImage> {
    if (response.status === 404) {
      await this.discardBody(response);
      throw new NotFoundException('Image not found');
    }
    if (!response.ok) {
      await this.discardBody(response);
      throw new BadGatewayException(`Image upstream returned HTTP ${response.status}`);
    }

    const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
      await this.discardBody(response);
      throw new BadGatewayException('Image upstream returned an unsupported content type');
    }

    const declaredLength = Number(response.headers.get('content-length') ?? '');
    if (Number.isFinite(declaredLength) && declaredLength > this.maxBytes) {
      await this.discardBody(response);
      throw new PayloadTooLargeException('Proxied image is too large');
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(await response.arrayBuffer());
    } catch {
      throw new BadGatewayException('Image upstream response could not be read');
    }
    if (buffer.length === 0) throw new BadGatewayException('Image upstream returned an empty body');
    if (buffer.length > this.maxBytes) throw new PayloadTooLargeException('Proxied image is too large');

    return { buffer, contentType, sourceUrl };
  }

  private normalizeImagePath(publicPath: string | string[]): string[] {
    const raw = Array.isArray(publicPath) ? publicPath.join('/') : String(publicPath ?? '');
    const segments = raw.split('/').filter((segment) => segment.length > 0);
    if (segments.length === 0) throw new BadRequestException('Image path is required');
    for (const segment of segments) {
      if (segment === '.' || segment === '..' || segment.includes('\\') || segment.includes('\0')) {
        throw new BadRequestException('Invalid image path');
      }
    }
    return segments;
  }

  private isYandexImageHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    return host === 'yandex.net' || host.endsWith('.yandex.net');
  }

  private isAllowedUpstreamHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    return (
      this.isYandexImageHost(host) ||
      host === 'kinopoiskapiunofficial.tech' ||
      host.endsWith('.kinopoiskapiunofficial.tech')
    );
  }

  private isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  private async discardBody(response: Response): Promise<void> {
    try {
      await response.body?.cancel();
    } catch {
      // Тело уже прочитано/закрыто — не мешает обработке ошибки.
    }
  }
}
