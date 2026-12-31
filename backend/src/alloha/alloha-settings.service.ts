import { Injectable } from '@nestjs/common';
import { AllohaSettings, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isAllohaListType, type AllohaListType } from './alloha.constants';
import { UpdateAllohaSettingsDto } from './dto/alloha-settings.dto';

export interface AllohaSettingsView {
  token: string;
  tokenConfigured: boolean;
  autoEnabled: boolean;
  autoIntervalMinutes: number;
  autoPagesPerRun: number;
  autoDelayMs: number;
  autoMaxAttempts: number;
  autoList: AllohaListType;
  autoNextPage: number;
  lastAutoRunAt: Date | null;
  autoStoppedReason: string | null;
}

const CACHE_TTL_MS = 5_000;
const SETTINGS_ID = 1;

@Injectable()
export class AllohaSettingsService {
  private cache: { value: AllohaSettingsView; expiresAt: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async getEffective(): Promise<AllohaSettingsView> {
    if (this.cache && this.cache.expiresAt > Date.now()) return this.cache.value;
    const row = await this.getOrCreateRow();
    const value = this.toView(row);
    this.cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  }

  async update(dto: UpdateAllohaSettingsDto = {}): Promise<AllohaSettingsView> {
    const current = await this.getEffective();
    const data: Prisma.AllohaSettingsUpdateInput = {};

    if (dto.token !== undefined) {
      const token = typeof dto.token === 'string' ? dto.token.trim() : '';
      data.token = token ? token : null;
    }
    if (dto.autoEnabled !== undefined) {
      data.autoEnabled = dto.autoEnabled;
      // При включении не ждём очередной интервал — первый тик должен запланировать страницы сразу.
      if (dto.autoEnabled && !current.autoEnabled) {
        data.lastAutoRunAt = null;
        data.autoStoppedReason = null;
      }
    }
    if (dto.autoIntervalMinutes !== undefined) data.autoIntervalMinutes = dto.autoIntervalMinutes;
    if (dto.autoPagesPerRun !== undefined) data.autoPagesPerRun = dto.autoPagesPerRun;
    if (dto.autoDelayMs !== undefined) data.autoDelayMs = dto.autoDelayMs;
    if (dto.autoMaxAttempts !== undefined) data.autoMaxAttempts = dto.autoMaxAttempts;
    if (dto.autoList !== undefined) {
      data.autoList = dto.autoList;
      // При смене списка курсор прошлого списка бессмысленен.
      if (dto.autoList !== current.autoList && dto.autoNextPage === undefined) data.autoNextPage = 1;
    }
    if (dto.autoNextPage !== undefined) data.autoNextPage = dto.autoNextPage;

    if (Object.keys(data).length === 0) return current;

    const row = await this.prisma.allohaSettings.upsert({
      where: { id: SETTINGS_ID },
      update: data,
      create: { id: SETTINGS_ID, ...(data as Prisma.AllohaSettingsCreateInput) },
    });
    const value = this.toView(row);
    this.cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  }

  /** Авто-режим поставил очередную порцию страниц в очередь. */
  async markAutoPlanned(nextPage: number, at: Date = new Date()): Promise<AllohaSettingsView> {
    const row = await this.prisma.allohaSettings.upsert({
      where: { id: SETTINGS_ID },
      update: { autoNextPage: nextPage, lastAutoRunAt: at, autoStoppedReason: null },
      create: { id: SETTINGS_ID, autoNextPage: nextPage, lastAutoRunAt: at },
    });
    const value = this.toView(row);
    this.cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
    return value;
  }

  /** Останов авто-режима (конец списка, неверный токен). Курсор возвращается на первую страницу. */
  async stopAuto(reason: string): Promise<void> {
    const stopped = reason.slice(0, 1000);
    await this.prisma.allohaSettings.upsert({
      where: { id: SETTINGS_ID },
      update: { autoEnabled: false, autoNextPage: 1, autoStoppedReason: stopped },
      create: { id: SETTINGS_ID, autoEnabled: false, autoNextPage: 1, autoStoppedReason: stopped },
    });
    this.cache = null;
  }

  private async getOrCreateRow(): Promise<AllohaSettings> {
    const existing = await this.prisma.allohaSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (existing) return existing;
    try {
      return await this.prisma.allohaSettings.create({ data: { id: SETTINGS_ID } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.allohaSettings.findUniqueOrThrow({ where: { id: SETTINGS_ID } });
      }
      throw error;
    }
  }

  private toView(row: AllohaSettings): AllohaSettingsView {
    const token = (row.token ?? '').trim();
    return {
      token,
      tokenConfigured: Boolean(token),
      autoEnabled: row.autoEnabled,
      autoIntervalMinutes: row.autoIntervalMinutes,
      autoPagesPerRun: row.autoPagesPerRun,
      autoDelayMs: row.autoDelayMs,
      autoMaxAttempts: row.autoMaxAttempts,
      autoList: isAllohaListType(row.autoList) ? row.autoList : 'movie',
      autoNextPage: row.autoNextPage,
      lastAutoRunAt: row.lastAutoRunAt,
      autoStoppedReason: row.autoStoppedReason,
    };
  }
}
