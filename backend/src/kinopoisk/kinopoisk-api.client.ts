import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { asRecord, bigIntToJson, toBigIntId } from '../common/value-parsers';

/**
 * Тонкий клиент kinopoiskapiunofficial.tech.
 * Ключ берётся ТОЛЬКО из KINOPOISK_API_TOKEN и никогда не возвращается в API/логах.
 */
@Injectable()
export class KinopoiskApiClient {
  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean((this.config.get<string>('film.kinopoiskApiToken') ?? '').trim());
  }

  async fetchFilm(kinopoiskId: bigint): Promise<Record<string, unknown>> {
    const token = (this.config.get<string>('film.kinopoiskApiToken') ?? '').trim();
    if (!token) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        message: 'KINOPOISK_API_TOKEN is not configured on the server',
        error: 'kinopoisk_api_key_missing',
      });
    }
    const baseUrl = this.config.getOrThrow<string>('film.kinopoiskApiBaseUrl');
    const timeoutMs = this.config.get<number>('film.kinopoiskApiTimeoutMs') ?? 10_000;

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/v2.2/films/${kinopoiskId.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json', 'X-API-KEY': token },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new BadGatewayException('Kinopoisk API request timed out');
      }
      throw new BadGatewayException('Kinopoisk API is unavailable');
    }

    if (response.status === 404) {
      throw new NotFoundException(`Film ${kinopoiskId.toString()} was not found in Kinopoisk API`);
    }
    if (response.status === 429) {
      throw new HttpException(
        'Kinopoisk API rate limit exceeded; try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new BadGatewayException(
        `Kinopoisk API rejected the API key (HTTP ${response.status}). Check KINOPOISK_API_TOKEN.`,
      );
    }
    if (!response.ok) {
      throw new BadGatewayException(`Kinopoisk API returned HTTP ${response.status}`);
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new BadGatewayException('Kinopoisk API returned invalid JSON');
    }
    const record = asRecord(parsed);
    if (!record) throw new BadGatewayException('Kinopoisk API returned a non-object JSON payload');

    const payloadId = toBigIntId(record.kinopoiskId);
    if (payloadId === null) {
      record.kinopoiskId = bigIntToJson(kinopoiskId);
    } else if (payloadId !== kinopoiskId) {
      throw new BadGatewayException('Kinopoisk API returned a payload for a different kinopoiskId');
    }
    return record;
  }
}

