import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { asRecord, asString, toBigIntId } from '../common/value-parsers';
import { type AllohaListType } from './alloha.constants';

export type AllohaErrorCode =
  | 'invalid_token'
  | 'api_error'
  | 'network'
  | 'timeout'
  | 'http'
  | 'invalid_response';

/**
 * Ошибка обращения к Alloha. Наружу отдаётся как 502 с машиночитаемым кодом,
 * чтобы воркер мог отличить неверный токен от временного сбоя.
 */
export class AllohaApiError extends BadGatewayException {
  constructor(
    public readonly code: AllohaErrorCode,
    message: string,
  ) {
    super({ statusCode: 502, message, error: code });
  }
}

export interface AllohaListPage {
  items: Record<string, unknown>[];
  nextPage: number | null;
  prevPage: number | null;
  /** Страница за пределами списка или пустой data: список закончился. */
  exhausted: boolean;
}

/**
 * Тонкий клиент api.alloha.tv.
 * Токен передаётся в query-параметре token (как требует API) и берётся из настроек в БД.
 */
@Injectable()
export class AllohaApiClient {
  constructor(private readonly config: ConfigService) {}

  async fetchFilm(token: string, kinopoiskId: bigint): Promise<Record<string, unknown>> {
    const record = await this.request(token, { kp: kinopoiskId.toString() });
    if (record.status !== 'success') {
      const info = this.errorInfo(record);
      if (this.isInvalidToken(info)) throw this.invalidTokenError();
      if (/not movie/i.test(info)) {
        throw new NotFoundException(`Фильм ${kinopoiskId.toString()} не найден в Alloha API`);
      }
      throw new AllohaApiError('api_error', `Alloha API вернул ошибку: ${info}`);
    }

    const data = asRecord(record.data);
    if (!data) throw new AllohaApiError('invalid_response', 'Alloha API вернул фильм в неожиданном формате');
    const payloadId = toBigIntId(data.id_kp);
    if (payloadId !== null && payloadId !== kinopoiskId) {
      throw new AllohaApiError('invalid_response', 'Alloha API вернул фильм для другого kinopoiskId');
    }
    return data;
  }

  async fetchListPage(
    token: string,
    list: AllohaListType,
    page: number,
  ): Promise<AllohaListPage> {
    const record = await this.request(token, { order: 'date', list, page: String(page) });
    if (record.status !== 'success') {
      const info = this.errorInfo(record);
      if (this.isInvalidToken(info)) throw this.invalidTokenError();
      // За последней страницей Alloha отвечает status=error, error_info="not movies".
      if (/not movie/i.test(info)) {
        return { items: [], nextPage: null, prevPage: null, exhausted: true };
      }
      throw new AllohaApiError('api_error', `Alloha API вернул ошибку: ${info}`);
    }

    const items: Record<string, unknown>[] = [];
    if (Array.isArray(record.data)) {
      for (const item of record.data) {
        const entry = asRecord(item);
        if (entry) items.push(entry);
      }
    } else {
      const entry = asRecord(record.data);
      if (entry) items.push(entry);
    }

    return {
      items,
      nextPage: this.pageNumber(record.next_page),
      prevPage: this.pageNumber(record.prev_page),
      exhausted: items.length === 0,
    };
  }

  private async request(token: string, params: Record<string, string>): Promise<Record<string, unknown>> {
    const cleanToken = token.trim();
    if (!cleanToken) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        message: 'Токен Alloha не задан. Укажите его в настройках на странице Alloha.',
        error: 'alloha_token_missing',
      });
    }

    const baseUrl =
      this.config.get<string>('alloha.baseUrl') ?? 'https://api.alloha.tv';
    const timeoutMs = this.config.get<number>('alloha.timeoutMs') ?? 10_000;

    let url: URL;
    try {
      url = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    } catch {
      throw new AllohaApiError('api_error', 'ALLOHA_API_BASE_URL задан некорректно');
    }
    url.searchParams.set('token', cleanToken);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new AllohaApiError('timeout', 'Alloha API не ответил вовремя');
      }
      throw new AllohaApiError('network', 'Alloha API недоступен');
    }

    if (response.status === 401 || response.status === 403) throw this.invalidTokenError(response.status);
    if (!response.ok) throw new AllohaApiError('http', `Alloha API вернул HTTP ${response.status}`);

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new AllohaApiError('invalid_response', 'Alloha API вернул некорректный JSON');
    }
    const record = asRecord(parsed);
    if (!record) throw new AllohaApiError('invalid_response', 'Alloha API вернул не объект JSON');
    return record;
  }

  private errorInfo(record: Record<string, unknown>): string {
    return asString(record.error_info, 300) ?? 'unknown error';
  }

  private isInvalidToken(info: string): boolean {
    return /not valid token|invalid token/i.test(info);
  }

  private invalidTokenError(status?: number): AllohaApiError {
    const suffix = status ? ` (HTTP ${status})` : '';
    return new AllohaApiError(
      'invalid_token',
      `Alloha API отклонил токен${suffix}. Проверьте токен в настройках Alloha.`,
    );
  }

  private pageNumber(value: unknown): number | null {
    if (typeof value === 'number') {
      return Number.isInteger(value) && value >= 1 ? value : null;
    }
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
      const parsed = Number(value.trim());
      return parsed >= 1 ? parsed : null;
    }
    return null;
  }
}
