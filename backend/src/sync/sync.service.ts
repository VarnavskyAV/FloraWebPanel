import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PrismaService } from '../prisma/prisma.service';
import {
  asDate,
  asInt,
  asRecord,
  asString,
  toBigIntId,
} from '../common/value-parsers';

const MAX_SESSION_SECONDS = 31 * 24 * 60 * 60;

@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /**
   * Импорт flora.profile v2 «как есть».
   *
   * Раскладывание по таблицам:
   *  profile            → users (nickname, avatarUri, profileId, ...)
   *  favorites          → favorites
   *  watchHistory       → watch_history
   *  resumePoints       → resume_points
   *  activityEvents     → activity_events (идемпотентно по eventId)
   *  sessions           → sessions_log
   *  settings           → user_settings
   *  appearance         → user_appearance
   *  searchHistory / onboarding / updatePreferences → JSONB в users
   *
   * Неизвестные поля не отвергаются и целиком сохраняются в users.flora_profile_raw.
   */
  async importProfile(userId: string, body: unknown) {
    const data = asRecord(body);
    if (!data) throw new BadRequestException('Profile JSON must be an object');

    const now = new Date();
    const skipped: Record<string, number> = {};
    const skip = (section: string) => {
      skipped[section] = (skipped[section] ?? 0) + 1;
    };

    let favoritesImported = 0;
    let watchHistoryImported = 0;
    let resumeImported = 0;
    let settingsSnapshot: { language: string; theme: string } | null = null;
    let appearanceSnapshot: { themeMode: string; colors: unknown } | null = null;
    let profileUpdated = false;

    const result = await this.prisma.$transaction(
      async (tx) => {
        // ── users / profile ────────────────────────────────────────────────
        const userData: Prisma.UserUpdateInput = { floraProfileRaw: data as Prisma.InputJsonValue };
        const profile = asRecord(data.profile);
        if (profile) {
          if ('id' in profile) userData.profileId = asString(profile.id, 128) ?? null;
          if ('nickname' in profile) {
            const nickname = asString(profile.nickname, 100);
            if (nickname) userData.nickname = nickname;
            else skip('profile.nickname');
          }
          if ('avatarUri' in profile) userData.avatarUri = asString(profile.avatarUri, 2048) ?? null;
          if ('createdAt' in profile) {
            const date = asDate(profile.createdAt);
            if (date) userData.profileCreatedAt = date;
            else skip('profile.createdAt');
          }
          if ('lastLoginAt' in profile) {
            const date = asDate(profile.lastLoginAt);
            if (date) userData.profileLastLoginAt = date;
            else skip('profile.lastLoginAt');
          }
        }
        await tx.user.update({ where: { id: userId }, data: userData });
        profileUpdated = Boolean(profile);

        // ── searchHistory / onboarding / updatePreferences ───────────────
        const jsonData: Prisma.UserUpdateInput = {};
        if ('searchHistory' in data) {
          jsonData.searchHistory = this.toJson(data.searchHistory);
        }
        if ('onboarding' in data) jsonData.onboarding = this.toJson(data.onboarding);
        if ('updatePreferences' in data) {
          jsonData.updatePreferences = this.toJson(data.updatePreferences);
        }
        if (Object.keys(jsonData).length > 0) {
          await tx.user.update({ where: { id: userId }, data: jsonData });
        }

        // ── favorites ──────────────────────────────────────────────────────
        const favorites = this.items(data.favorites, 'favorites', skip);
        for (const item of favorites) {
          const filmId = toBigIntId(item.filmId);
          if (filmId === null) {
            skip('favorites');
            continue;
          }
          const addedAt = asDate(item.addedAt) ?? now;
          const isFavorite = typeof item.isFavorite === 'boolean' ? item.isFavorite : true;
          await tx.favorite.upsert({
            where: { userId_filmId: { userId, filmId } },
            create: {
              userId,
              filmId,
              title: asString(item.title, 500) ?? '',
              posterUrl: asString(item.posterUrl, 2048) ?? null,
              type: asString(item.type, 64) ?? null,
              addedAt,
              isFavorite,
            },
            update: {
              title: asString(item.title, 500) ?? '',
              posterUrl: asString(item.posterUrl, 2048) ?? null,
              type: asString(item.type, 64) ?? null,
              addedAt,
              isFavorite,
              updatedAt: now,
            },
          });
          favoritesImported += 1;
        }

        // ── watchHistory ───────────────────────────────────────────────────
        for (const item of this.items(data.watchHistory, 'watchHistory', skip)) {
          const filmId = toBigIntId(item.filmId);
          if (filmId === null) {
            skip('watchHistory');
            continue;
          }
          const lastWatchedAt = asDate(item.lastWatchedAt) ?? now;
          const progress = this.nonNegativeInt(item.progressSeconds) ?? 0;
          const total = this.nonNegativeInt(item.totalDurationSeconds) ?? 0;
          await tx.watchHistory.upsert({
            where: { userId_filmId: { userId, filmId } },
            create: {
              userId,
              filmId,
              title: asString(item.title, 500) ?? '',
              posterUrl: asString(item.posterUrl, 2048) ?? null,
              progressSeconds: progress,
              totalDurationSeconds: total,
              status: asString(item.status, 32) ?? 'watching',
              type: asString(item.type, 64) ?? null,
              lastWatchedAt,
            },
            update: {
              title: asString(item.title, 500) ?? '',
              posterUrl: asString(item.posterUrl, 2048) ?? null,
              progressSeconds: progress,
              totalDurationSeconds: total,
              status: asString(item.status, 32) ?? 'watching',
              type: asString(item.type, 64) ?? null,
              lastWatchedAt,
              updatedAt: now,
            },
          });
          watchHistoryImported += 1;
        }

        // ── resumePoints ───────────────────────────────────────────────────
        for (const item of this.items(data.resumePoints, 'resumePoints', skip)) {
          const movieId = toBigIntId(item.movieId);
          if (movieId === null) {
            skip('resumePoints');
            continue;
          }
          const seasonIndex = this.index(item.seasonIndex) ?? 0;
          const episodeIndex = this.index(item.episodeIndex) ?? 0;
          const updatedAt = asDate(item.updatedAt) ?? now;
          await tx.resumePoint.upsert({
            where: {
              userId_movieId_seasonIndex_episodeIndex: {
                userId,
                movieId,
                seasonIndex,
                episodeIndex,
              },
            },
            create: {
              userId,
              movieId,
              title: asString(item.title, 500) ?? '',
              seasonIndex,
              episodeIndex,
              positionMs: this.nonNegativeInt(item.positionMs) ?? 0,
              durationMs: this.nonNegativeInt(item.durationMs) ?? 0,
              translation: asString(item.translation, 128) ?? null,
              isFinished: typeof item.isFinished === 'boolean' ? item.isFinished : false,
              wasPlaying: typeof item.wasPlaying === 'boolean' ? item.wasPlaying : true,
              updatedAt,
            },
            update: {
              title: asString(item.title, 500) ?? '',
              positionMs: this.nonNegativeInt(item.positionMs) ?? 0,
              durationMs: this.nonNegativeInt(item.durationMs) ?? 0,
              translation: asString(item.translation, 128) ?? null,
              isFinished: typeof item.isFinished === 'boolean' ? item.isFinished : false,
              wasPlaying: typeof item.wasPlaying === 'boolean' ? item.wasPlaying : true,
              updatedAt,
            },
          });
          resumeImported += 1;
        }

        // ── activityEvents (идемпотентно на уровне БД) ─────────────────────
        const eventRows: Prisma.ActivityEventCreateManyInput[] = [];
        for (const item of this.items(data.activityEvents, 'activityEvents', skip)) {
          const eventId = asString(item.eventId, 128);
          const type = asString(item.type, 64);
          if (!eventId || !type) {
            skip('activityEvents');
            continue;
          }
          const metadata = asRecord(item.metadata);
          eventRows.push({
            eventId,
            userId,
            type,
            filmId: metadata ? toBigIntId(metadata.filmId) : null,
            metadata: this.toJson(metadata),
            occurredAt: asDate(item.timestamp) ?? now,
          });
        }
        const insertedEvents = eventRows.length
          ? await tx.activityEvent.createMany({ data: eventRows, skipDuplicates: true })
          : { count: 0 };

        // ── sessions ───────────────────────────────────────────────────────
        let sessionsReceived = 0;
        let sessionsChanged = 0;
        for (const item of this.items(data.sessions, 'sessions', skip)) {
          const sessionId = asString(item.sessionId, 128);
          const startedAt = asDate(item.startedAt);
          if (!sessionId || !startedAt) {
            skip('sessions');
            continue;
          }
          const endedAt = asDate(item.endedAt);
          if (endedAt && endedAt.getTime() < startedAt.getTime()) {
            skip('sessions');
            continue;
          }
          const computed =
            this.nonNegativeInt(item.durationSeconds) ??
            (endedAt ? Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000)) : 0);
          const durationSeconds = Math.min(computed, MAX_SESSION_SECONDS);
          const existing = await tx.sessionLog.findUnique({
            where: { userId_sessionId: { userId, sessionId } },
          });
          if (!existing) {
            await tx.sessionLog.create({
              data: { userId, sessionId, startedAt, endedAt, durationSeconds },
            });
          } else {
            await tx.sessionLog.update({
              where: { id: existing.id },
              data: {
                startedAt: startedAt < existing.startedAt ? startedAt : existing.startedAt,
                endedAt:
                  endedAt && (!existing.endedAt || endedAt > existing.endedAt)
                    ? endedAt
                    : existing.endedAt,
                durationSeconds: Math.max(existing.durationSeconds, durationSeconds),
              },
            });
          }
          sessionsReceived += 1;
          sessionsChanged += 1;
        }

        // ── settings ───────────────────────────────────────────────────────
        const settings = asRecord(data.settings);
        if (settings) {
          const language = asString(settings.language, 16) ?? 'ru';
          const theme = asString(settings.theme, 32) ?? 'system';
          const row = await tx.userSettings.upsert({
            where: { userId },
            create: { userId, language, theme },
            update: { language, theme, updatedAt: now },
          });
          settingsSnapshot = { language: row.language, theme: row.theme };
        }

        // ── appearance ─────────────────────────────────────────────────────
        const appearance = asRecord(data.appearance);
        if (appearance) {
          const themeMode = asString(appearance.themeMode, 32) ?? 'system';
          const colors = appearance.colors === undefined ? {} : appearance.colors;
          const row = await tx.userAppearance.upsert({
            where: { userId },
            create: {
              userId,
              themeMode,
              colors: this.toJson(colors),
            },
            update: {
              themeMode,
              colors: this.toJson(colors),
              updatedAt: now,
            },
          });
          appearanceSnapshot = { themeMode: row.themeMode, colors: row.colors ?? {} };
        }

        return {
          favorites: favoritesImported,
          watchHistory: watchHistoryImported,
          resumePoints: resumeImported,
          activityEvents: { received: eventRows.length, upserted: insertedEvents.count },
          sessions: { received: sessionsReceived, upserted: sessionsChanged },
        };
      },
      { maxWait: 10_000, timeout: 120_000 },
    );

    // Realtime-уведомления другим устройствам пользователя после коммита.
    if (result.favorites > 0) {
      this.realtime.emitToUser(userId, 'favorite.updated', {
        action: 'sync',
        count: result.favorites,
      });
    }
    if (result.resumePoints > 0) {
      this.realtime.emitToUser(userId, 'resume.updated', {
        action: 'sync',
        count: result.resumePoints,
      });
    }
    if (settingsSnapshot || appearanceSnapshot) {
      this.realtime.emitToUser(userId, 'settings.updated', {
        action: 'sync',
        ...(settingsSnapshot ? { settings: settingsSnapshot } : {}),
        ...(appearanceSnapshot ? { appearance: appearanceSnapshot } : {}),
      });
    }

    return {
      imported: true,
      profileUpdated,
      favorites: { imported: result.favorites },
      watchHistory: { imported: result.watchHistory },
      resumePoints: { imported: result.resumePoints },
      activityEvents: {
        received: result.activityEvents.received,
        inserted: result.activityEvents.upserted,
        duplicates: result.activityEvents.received - result.activityEvents.upserted,
      },
      sessions: result.sessions,
      settingsUpdated: Boolean(settingsSnapshot),
      appearanceUpdated: Boolean(appearanceSnapshot),
      skipped,
    };
  }

  /** Возвращает массив объектов; не-массив — пустой список + skipped. */
  private items(value: unknown, section: string, skip: (section: string) => void): Record<string, unknown>[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      skip(section);
      return [];
    }
    return value.filter((item): item is Record<string, unknown> => Boolean(asRecord(item)));
  }

  private nonNegativeInt(value: unknown): number | null {
    const parsed = asInt(value, 0, 2_147_483_647);
    return parsed;
  }

  private index(value: unknown): number | null {
    return asInt(value, 0, 100_000);
  }

  /**
   * undefined → Prisma.JsonNull (поле необязательное), иначе — значение как есть.
   * На вход сюда попадают только данные, прошедшие JSON.parse, поэтому сериализация безопасна.
   */
  private toJson(value: unknown): Prisma.InputJsonValue {
    return (value === undefined ? Prisma.JsonNull : value) as Prisma.InputJsonValue;
  }
}
