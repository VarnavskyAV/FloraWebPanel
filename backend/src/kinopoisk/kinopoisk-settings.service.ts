import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KinopoiskSettings, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateKinopoiskSettingsDto } from './dto/kinopoisk-settings.dto';

export interface KinopoiskSettingsView {
  autoEnabled: boolean;
  autoIntervalMinutes: number;
  autoBatchSize: number;
  autoDelayMs: number;
  autoMaxAttempts: number;
  lastAutoRunAt: Date | null;
  imageProxyEnabled: boolean;
  imageProxyBaseUrl: string;
  /** Ключ Kinopoisk API задан в окружении; сам ключ никогда не возвращается. */
  apiKeyConfigured: boolean;
}

const CACHE_TTL_MS = 5_000;
const SETTINGS_ID = 1;

@Injectable()
export class KinopoiskSettingsService {
  private cache: { value: KinopoiskSettingsView; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getEffective(): Promise<KinopoiskSettingsView> {
    if (this.cache && this.cache.expiresAt > Date.now()) return this.cache.value;
    const row = await this.getOrCreateRow();
    const value = this.toView(row);
    this.cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  }

  async update(dto: UpdateKinopoiskSettingsDto = {}): Promise<KinopoiskSettingsView> {
    const current = await this.getEffective();
    const data: Prisma.KinopoiskSettingsUpdateInput = {};

    if (dto.autoEnabled !== undefined) {
      data.autoEnabled = dto.autoEnabled;
      // При включении авто-режима не ждём очередной интервал — первый тик должен увидеть очередь сразу.
      if (dto.autoEnabled && !current.autoEnabled) data.lastAutoRunAt = null;
    }
    if (dto.autoIntervalMinutes !== undefined) data.autoIntervalMinutes = dto.autoIntervalMinutes;
    if (dto.autoBatchSize !== undefined) data.autoBatchSize = dto.autoBatchSize;
    if (dto.autoDelayMs !== undefined) data.autoDelayMs = dto.autoDelayMs;
    if (dto.autoMaxAttempts !== undefined) data.autoMaxAttempts = dto.autoMaxAttempts;
    if (dto.imageProxyEnabled !== undefined) data.imageProxyEnabled = dto.imageProxyEnabled;
    if (dto.imageProxyBaseUrl !== undefined) {
      data.imageProxyBaseUrl =
        dto.imageProxyBaseUrl === null ? null : this.normalizeProxyBaseUrl(dto.imageProxyBaseUrl);
    }
    if (Object.keys(data).length === 0) return current;

    const row = await this.prisma.kinopoiskSettings.upsert({
      where: { id: SETTINGS_ID },
      update: data,
      create: { id: SETTINGS_ID, ...(data as Prisma.KinopoiskSettingsCreateInput) },
    });
    const value = this.toView(row);
    this.cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  }

  /** Отметить время последнего запуска авто-воркера (для расчёта интервала). */
  async markAutoRun(at: Date = new Date()): Promise<void> {
    await this.prisma.kinopoiskSettings.upsert({
      where: { id: SETTINGS_ID },
      update: { lastAutoRunAt: at },
      create: { id: SETTINGS_ID, lastAutoRunAt: at },
    });
    this.cache = null;
  }

  normalizeProxyBaseUrl(value: string): string {
    let parsed: URL;
    try {
      parsed = new URL(value.trim());
    } catch {
      throw new BadRequestException('imageProxyBaseUrl must be a valid URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('imageProxyBaseUrl must use http or https');
    }
    // Прокси-пути (/images/ и /get-kinopoisk-image/) добавляются к origin, поэтому path отбрасываем.
    return parsed.origin;
  }

  private async getOrCreateRow(): Promise<KinopoiskSettings> {
    const existing = await this.prisma.kinopoiskSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (existing) return existing;
    try {
      return await this.prisma.kinopoiskSettings.create({ data: { id: SETTINGS_ID } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.kinopoiskSettings.findUniqueOrThrow({ where: { id: SETTINGS_ID } });
      }
      throw error;
    }
  }

  private toView(row: KinopoiskSettings): KinopoiskSettingsView {
    const defaultBase = (
      this.config.get<string>('imageProxy.baseUrl') ??
      this.config.get<string>('app.publicUrl') ??
      'http://localhost:3000'
    ).replace(/\/+$/, '');
    return {
      autoEnabled: row.autoEnabled,
      autoIntervalMinutes: row.autoIntervalMinutes,
      autoBatchSize: row.autoBatchSize,
      autoDelayMs: row.autoDelayMs,
      autoMaxAttempts: row.autoMaxAttempts,
      lastAutoRunAt: row.lastAutoRunAt,
      imageProxyEnabled: row.imageProxyEnabled,
      imageProxyBaseUrl: row.imageProxyBaseUrl ?? defaultBase,
      apiKeyConfigured: Boolean((this.config.get<string>('film.kinopoiskApiToken') ?? '').trim()),
    };
  }
}
