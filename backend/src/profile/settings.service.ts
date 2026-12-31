import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { UpdateAppearanceDto } from './dto/appearance.dto';
import { UpdateSettingsDto } from './dto/settings.dto';

const DEFAULT_SETTINGS = { language: 'ru', theme: 'system' };
const DEFAULT_APPEARANCE = { themeMode: 'system', colors: {} };

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getSettings(userId: string) {
    const row = await this.prisma.userSettings.findUnique({ where: { userId } });
    return {
      language: row?.language ?? DEFAULT_SETTINGS.language,
      theme: row?.theme ?? DEFAULT_SETTINGS.theme,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async updateSettings(userId: string, dto: UpdateSettingsDto) {
    const row = await this.prisma.userSettings.upsert({
      where: { userId },
      create: {
        userId,
        language: dto.language ?? DEFAULT_SETTINGS.language,
        theme: dto.theme ?? DEFAULT_SETTINGS.theme,
      },
      update: {
        ...(dto.language !== undefined ? { language: dto.language } : {}),
        ...(dto.theme !== undefined ? { theme: dto.theme } : {}),
        updatedAt: new Date(),
      },
    });
    const settings = { language: row.language, theme: row.theme };
    this.realtime.emitToUser(userId, 'settings.updated', { action: 'settings', settings });
    return { ...settings, updatedAt: row.updatedAt };
  }

  async resetSettings(userId: string) {
    await this.prisma.userSettings.deleteMany({ where: { userId } });
    this.realtime.emitToUser(userId, 'settings.updated', {
      action: 'settings.reset',
      settings: DEFAULT_SETTINGS,
    });
    return { ...DEFAULT_SETTINGS, updatedAt: null };
  }

  async getAppearance(userId: string) {
    const row = await this.prisma.userAppearance.findUnique({ where: { userId } });
    return {
      themeMode: row?.themeMode ?? DEFAULT_APPEARANCE.themeMode,
      colors: row?.colors ?? {},
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async updateAppearance(userId: string, dto: UpdateAppearanceDto) {
    const row = await this.prisma.userAppearance.upsert({
      where: { userId },
      create: {
        userId,
        themeMode: dto.themeMode ?? DEFAULT_APPEARANCE.themeMode,
        colors: (dto.colors ?? {}) as object,
      },
      update: {
        ...(dto.themeMode !== undefined ? { themeMode: dto.themeMode } : {}),
        ...(dto.colors !== undefined ? { colors: dto.colors as object } : {}),
        updatedAt: new Date(),
      },
    });
    const appearance = { themeMode: row.themeMode, colors: row.colors ?? {} };
    this.realtime.emitToUser(userId, 'settings.updated', {
      action: 'appearance',
      appearance,
    });
    return { ...appearance, updatedAt: row.updatedAt };
  }

  async resetAppearance(userId: string) {
    await this.prisma.userAppearance.deleteMany({ where: { userId } });
    this.realtime.emitToUser(userId, 'settings.updated', {
      action: 'appearance.reset',
      appearance: DEFAULT_APPEARANCE,
    });
    return { ...DEFAULT_APPEARANCE, updatedAt: null };
  }
}

