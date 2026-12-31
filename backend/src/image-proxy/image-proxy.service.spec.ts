import {
  BadGatewayException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KinopoiskSettingsService, KinopoiskSettingsView } from '../kinopoisk/kinopoisk-settings.service';
import {
  ImageProxyService,
  KINOPOISK_SOURCE_ORIGIN,
  YANDEX_AVATARS_ORIGIN,
} from './image-proxy.service';

const BASE = 'https://api.dispatcherio.ru';
const SOURCE_POSTER = 'https://kinopoiskapiunofficial.tech/images/posters/kp/666.jpg';
const YANDEX_IMAGE = 'https://avatars.mds.yandex.net/get-kinopoisk-image/1600647/uuid/600x900';
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

const settingsView = (overrides: Partial<KinopoiskSettingsView> = {}): KinopoiskSettingsView => ({
  autoEnabled: false,
  autoIntervalMinutes: 60,
  autoBatchSize: 5,
  autoDelayMs: 1500,
  autoMaxAttempts: 3,
  lastAutoRunAt: null,
  imageProxyEnabled: true,
  imageProxyBaseUrl: BASE,
  apiKeyConfigured: true,
  ...overrides,
});

class TestImageProxyService extends ImageProxyService {
  setFetch(fetchMock: typeof fetch): void {
    this.fetchImpl = fetchMock;
  }
}

const createService = (maxBytes = 1024, settings = settingsView()) => {
  const config = {
    get: (key: string): unknown => {
      if (key === 'imageProxy.maxBytes') return maxBytes;
      if (key === 'imageProxy.timeoutMs') return 5000;
      return undefined;
    },
  } as unknown as ConfigService;
  const settingsService = {
    getEffective: jest.fn().mockResolvedValue(settings),
  } as unknown as KinopoiskSettingsService;
  return new TestImageProxyService(config, settingsService);
};

const redirect = (location: string, status = 302): Response =>
  new Response(null, { status, headers: { location } });

const imageResponse = (bytes: Buffer = JPEG_BYTES): Response =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': 'image/jpeg' } });

describe('ImageProxyService — переписывание URL', () => {
  it('заменяет origin kinopoiskapiunofficial.tech на публичный origin прокси', () => {
    const service = createService();
    expect(service.rewriteUrl(SOURCE_POSTER, BASE)).toBe(
      'https://api.dispatcherio.ru/images/posters/kp/666.jpg',
    );
    expect(service.rewriteUrl('http://kinopoiskapiunofficial.tech/images/posters/kp_small/666.jpg', BASE)).toBe(
      'https://api.dispatcherio.ru/images/posters/kp_small/666.jpg',
    );
    expect(service.rewriteUrl(SOURCE_POSTER, `${BASE}/`)).toBe(
      'https://api.dispatcherio.ru/images/posters/kp/666.jpg',
    );
  });

  it('проксирует и конечный Yandex-адрес get-kinopoisk-image', () => {
    const service = createService();
    expect(service.rewriteUrl(YANDEX_IMAGE, BASE)).toBe(
      'https://api.dispatcherio.ru/get-kinopoisk-image/1600647/uuid/600x900',
    );
  });

  it('не трогает чужие домены, не-картиночные пути и уже проксированные URL', () => {
    const service = createService();
    const proxied = 'https://api.dispatcherio.ru/images/posters/kp/666.jpg';
    expect(service.rewriteUrl('https://example.com/images/posters/666.jpg', BASE)).toBe(
      'https://example.com/images/posters/666.jpg',
    );
    expect(service.rewriteUrl('https://kinopoiskapiunofficial.tech/api/v2.2/films/666', BASE)).toBe(
      'https://kinopoiskapiunofficial.tech/api/v2.2/films/666',
    );
    expect(service.rewriteUrl(proxied, BASE)).toBe(proxied);
    expect(service.rewriteUrl('not a url', BASE)).toBe('not a url');
  });

  it('сохраняет query-параметры исходной ссылки', () => {
    const service = createService();
    expect(service.rewriteUrl(`${SOURCE_POSTER}?v=2`, BASE)).toBe(
      'https://api.dispatcherio.ru/images/posters/kp/666.jpg?v=2',
    );
  });
});

describe('ImageProxyService — переписывание JSON-ответов', () => {
  it('переписывает вложенные poster/cover/logo-поля, но не raw_json и не metadata', () => {
    const service = createService();
    const original = {
      id: 'film-1',
      posterUrl: SOURCE_POSTER,
      posterUrlPreview: 'http://kinopoiskapiunofficial.tech/images/posters/kp_small/666.jpg',
      coverUrl: 'https://example.com/cover.jpg',
      logoUrl: null,
      webUrl: 'https://www.kinopoisk.ru/film/666/',
      resources: [{ title: 'Смотреть', url: 'https://ivi.ru/watch/666' }],
      relations: [{ targetFilm: { posterUrl: YANDEX_IMAGE } }],
      rawJson: { posterUrl: SOURCE_POSTER, nested: { logoUrl: SOURCE_POSTER } },
      payload: { posterUrl: SOURCE_POSTER },
      metadata: { posterUrl: SOURCE_POSTER },
      attributes: [{ key: 'editorial', value: { posterUrl: SOURCE_POSTER } }],
    };

    const rewritten = service.rewriteValue(original, BASE) as typeof original;
    expect(rewritten.posterUrl).toBe('https://api.dispatcherio.ru/images/posters/kp/666.jpg');
    expect(rewritten.posterUrlPreview).toBe(
      'https://api.dispatcherio.ru/images/posters/kp_small/666.jpg',
    );
    expect(rewritten.coverUrl).toBe('https://example.com/cover.jpg');
    expect(rewritten.logoUrl).toBeNull();
    expect(rewritten.webUrl).toBe('https://www.kinopoisk.ru/film/666/');
    expect(rewritten.resources[0].url).toBe('https://ivi.ru/watch/666');
    expect(rewritten.relations[0].targetFilm.posterUrl).toBe(
      'https://api.dispatcherio.ru/get-kinopoisk-image/1600647/uuid/600x900',
    );
    // Сырые и служебные поддеревья не изменяются.
    expect(rewritten.rawJson).toEqual(original.rawJson);
    expect(rewritten.rawJson.posterUrl).toBe(SOURCE_POSTER);
    expect(rewritten.payload).toEqual(original.payload);
    expect(rewritten.metadata).toEqual(original.metadata);
    expect(rewritten.attributes).toEqual(original.attributes);
  });

  it('rewriteResponse учитывает imageProxyEnabled и заданный origin', async () => {
    const enabled = createService(1024, settingsView({ imageProxyBaseUrl: 'https://cdn.example.test/' }));
    await expect(enabled.rewriteResponse({ posterUrl: SOURCE_POSTER })).resolves.toEqual({
      posterUrl: 'https://cdn.example.test/images/posters/kp/666.jpg',
    });

    const disabled = createService(1024, settingsView({ imageProxyEnabled: false }));
    await expect(disabled.rewriteResponse({ posterUrl: SOURCE_POSTER })).resolves.toEqual({
      posterUrl: SOURCE_POSTER,
    });
  });

  it('toSourceUrl возвращает исходный URL для обратного PATCH из админки', async () => {
    const service = createService(1024, settingsView({ imageProxyBaseUrl: `${BASE}/` }));
    await expect(service.toSourceUrl(`${BASE}/images/posters/kp/666.jpg`)).resolves.toBe(SOURCE_POSTER);
    await expect(
      service.toSourceUrl(`${BASE}/get-kinopoisk-image/1600647/uuid/600x900`),
    ).resolves.toBe(YANDEX_IMAGE);
    await expect(service.toSourceUrl('https://example.com/poster.jpg')).resolves.toBe(
      'https://example.com/poster.jpg',
    );
    await expect(service.toSourceUrl(null)).resolves.toBeNull();
  });
});

describe('ImageProxyService — загрузка изображения', () => {
  it('следует 302 Kinopoisk → avatars.mds.yandex.net и отдаёт байты картинки', async () => {
    const service = createService();
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(redirect(YANDEX_IMAGE, 302))
      .mockResolvedValueOnce(imageResponse());
    service.setFetch(fetchMock as unknown as typeof fetch);

    const result = await service.fetchImage('posters/kp/666.jpg');

    expect(result.buffer.equals(JPEG_BYTES)).toBe(true);
    expect(result.contentType).toBe('image/jpeg');
    expect(result.sourceUrl).toBe(SOURCE_POSTER);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [firstUrl, firstInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(firstUrl).toBe(SOURCE_POSTER);
    expect(firstInit.method).toBe('GET');
    expect(firstInit.redirect).toBe('manual');
    expect(JSON.stringify(firstInit.headers)).not.toContain('X-API-KEY');
    expect((firstInit.headers as Record<string, string>)['X-API-KEY']).toBeUndefined();

    const [secondUrl, secondInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(secondUrl).toBe(YANDEX_IMAGE);
    expect(secondInit.redirect).toBe('manual');
  });

  it('поддерживает прямые Yandex-ссылки get-kinopoisk-image', async () => {
    const service = createService();
    const fetchMock = jest.fn().mockResolvedValueOnce(imageResponse());
    service.setFetch(fetchMock as unknown as typeof fetch);

    await service.fetchImage(['get-kinopoisk-image', '1600647', 'uuid', '600x900']);

    expect(fetchMock.mock.calls[0][0]).toBe(YANDEX_IMAGE);
  });

  it('отклоняет редирект на сторонний хост (защита от SSRF)', async () => {
    const service = createService();
    const fetchMock = jest.fn().mockResolvedValueOnce(redirect('https://evil.example/poster.jpg'));
    service.setFetch(fetchMock as unknown as typeof fetch);

    await expect(service.fetchImage('posters/kp/666.jpg')).rejects.toBeInstanceOf(BadGatewayException);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('отклоняет не-image Content-Type и 404 upstream', async () => {
    const service = createService();
    const htmlFetch = jest.fn().mockResolvedValueOnce(
      new Response('<html>not an image</html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
    );
    service.setFetch(htmlFetch as unknown as typeof fetch);
    await expect(service.fetchImage('posters/kp/666.jpg')).rejects.toBeInstanceOf(
      BadGatewayException,
    );

    const missingService = createService();
    const missingFetch = jest.fn().mockResolvedValueOnce(new Response('nope', { status: 404 }));
    missingService.setFetch(missingFetch as unknown as typeof fetch);
    await expect(missingService.fetchImage('posters/kp/99999999.jpg')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('ограничивает размер изображения', async () => {
    const service = createService(8);
    const fetchMock = jest.fn().mockResolvedValueOnce(imageResponse());
    service.setFetch(fetchMock as unknown as typeof fetch);
    await expect(service.fetchImage('posters/kp/666.jpg')).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );

    const declaredService = createService(8);
    const declaredFetch = jest.fn().mockResolvedValueOnce(
      new Response(new Uint8Array(4), {
        status: 200,
        headers: { 'content-type': 'image/png', 'content-length': '100' },
      }),
    );
    declaredService.setFetch(declaredFetch as unknown as typeof fetch);
    await expect(declaredService.fetchImage('posters/kp/666.png')).rejects.toBeInstanceOf(
      PayloadTooLargeException,
    );
  });

  it('прекращает цепочку редиректов после лимита и не ходит в сеть при выключенном прокси', async () => {
    const service = createService();
    const loopFetch = jest.fn().mockImplementation(async () => redirect(YANDEX_IMAGE));
    service.setFetch(loopFetch as unknown as typeof fetch);
    await expect(service.fetchImage('posters/kp/666.jpg')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(loopFetch).toHaveBeenCalledTimes(6);

    const disabledService = createService(1024, settingsView({ imageProxyEnabled: false }));
    const disabledFetch = jest.fn();
    disabledService.setFetch(disabledFetch as unknown as typeof fetch);
    await expect(disabledService.fetchImage('posters/kp/666.jpg')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(disabledFetch).not.toHaveBeenCalled();
  });

  it('отклоняет path traversal и пустой путь', async () => {
    const service = createService();
    const fetchMock = jest.fn();
    service.setFetch(fetchMock as unknown as typeof fetch);
    await expect(service.fetchImage(['posters', '..', 'secret.jpg'])).rejects.toThrow();
    await expect(service.fetchImage('')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
