import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { bigIntToJson } from '../common/value-parsers';
import { PrismaService } from '../prisma/prisma.service';

interface ActivityAggRow {
  dau: number;
  wau: number;
  mau: number;
  eventsCount: number;
  viewUsers: number;
  favoriteUsers: number;
  favoriteAdds: number;
}

interface SessionAggRow {
  sessionsStarted: number;
  avgDurationSeconds: number;
}

interface NewUsersRow {
  newUsers: number;
}

interface TopFilmRow {
  filmId: string;
  views: number;
  title: string;
}

interface UserDayRow {
  id: string;
  day: string;
}

interface EventDayRow {
  userId: string;
  day: string;
}

const dayString = (date: Date): string => date.toISOString().slice(0, 10);

const startOfUtcDay = (value: Date = new Date()): Date =>
  new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));

const addUtcDays = (value: Date, days: number): Date =>
  new Date(value.getTime() + days * 24 * 60 * 60 * 1000);

/** Понедельник 00:00 UTC — начало недели для retention-когорт. */
const startOfWeekUtc = (value: Date): Date => {
  const day = startOfUtcDay(value);
  const offset = (day.getUTCDay() + 6) % 7;
  return addUtcDays(day, -offset);
};

@Injectable()
export class MetricsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MetricsService.name);

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    // Не блокируем старт API: исторические метрики досчитываются в фоне.
    setTimeout(() => {
      void this.recomputeRecent(14).catch((error) =>
        this.logger.warn(`Metrics bootstrap failed: ${(error as Error).message}`),
      );
    }, 1000);
  }

  /** Ежечасный cron: досчитывает сегодня и вчера (поздние события, рестарты, таймзоны). */
  @Cron('7 * * * *')
  async hourly(): Promise<void> {
    await this.recomputeRecent(2);
  }

  async recomputeRecent(days: number): Promise<{ recomputed: number; from: string; to: string }> {
    const today = startOfUtcDay();
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      await this.computeDay(addUtcDays(today, -offset));
    }
    return {
      recomputed: days,
      from: dayString(addUtcDays(today, -(days - 1))),
      to: dayString(today),
    };
  }

  async overview(rawDays?: number) {
    const days = Math.min(365, Math.max(1, Number(rawDays) || 30));
    const today = startOfUtcDay();
    const existing = await this.prisma.metricsDaily.findUnique({ where: { date: today } });
    if (!existing) await this.computeDay(today);

    const from = addUtcDays(today, -(days - 1));
    const rows = await this.prisma.metricsDaily.findMany({
      where: { date: { gte: from, lte: today } },
      orderBy: { date: 'asc' },
    });
    const series = rows.map((row) => this.toDto(row));

    const [users, films, blockedFilms, publicCollections, favorites, topFilms, cohortRetention] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.film.count(),
        this.prisma.film.count({ where: { isBlocked: true } }),
        this.prisma.collection.count({ where: { isPublic: true } }),
        this.prisma.favorite.count(),
        this.topFilmsForPeriod(from, today),
        this.cohortRetention(8),
      ]);

    const latest =
      series.find((row) => row.date === dayString(today)) ??
      (await this.computeDay(today));

    return {
      generatedAt: new Date().toISOString(),
      days,
      latest,
      series,
      totals: {
        users,
        films,
        blockedFilms,
        publicCollections,
        favorites,
        newUsersInPeriod: series.reduce((sum, row) => sum + row.newUsers, 0),
        sessionsInPeriod: series.reduce((sum, row) => sum + row.sessionsStarted, 0),
        eventsInPeriod: series.reduce((sum, row) => sum + row.eventsCount, 0),
        favoriteAddsInPeriod: series.reduce((sum, row) => sum + row.favoriteAdds, 0),
      },
      topFilms,
      cohortRetention,
    };
  }

  /**
   * Считает строку metrics_daily на дату (UTC).
   * DAU/WAU/MAU — по activity_events.occurred_at; сессии — по sessions_log.started_at.
   * top_films — топ view_film-событий дня.
   */
  async computeDay(day: Date) {
    const date = dayString(startOfUtcDay(day));

    const [activityRows, sessionRows, newUserRows, topFilmRows] = await Promise.all([
      this.prisma.$queryRaw<ActivityAggRow[]>`
        WITH e AS (
          SELECT
            user_id,
            type,
            (occurred_at AT TIME ZONE 'UTC')::date AS activity_day
          FROM activity_events
        )
        SELECT
          COUNT(DISTINCT e.user_id) FILTER (WHERE e.activity_day = ${date}::date)::int AS "dau",
          COUNT(DISTINCT e.user_id) FILTER (
            WHERE e.activity_day BETWEEN (${date}::date - 6) AND ${date}::date
          )::int AS "wau",
          COUNT(DISTINCT e.user_id) FILTER (
            WHERE e.activity_day BETWEEN (${date}::date - 29) AND ${date}::date
          )::int AS "mau",
          COUNT(*) FILTER (WHERE e.activity_day = ${date}::date)::int AS "eventsCount",
          COUNT(DISTINCT e.user_id) FILTER (
            WHERE e.activity_day = ${date}::date AND e.type = 'view_film'
          )::int AS "viewUsers",
          COUNT(DISTINCT e.user_id) FILTER (
            WHERE e.activity_day = ${date}::date AND e.type = 'add_favorite'
          )::int AS "favoriteUsers",
          COUNT(*) FILTER (
            WHERE e.activity_day = ${date}::date AND e.type = 'add_favorite'
          )::int AS "favoriteAdds"
        FROM e
        WHERE e.activity_day BETWEEN (${date}::date - 29) AND ${date}::date
      `,
      this.prisma.$queryRaw<SessionAggRow[]>`
        SELECT
          COUNT(*)::int AS "sessionsStarted",
          COALESCE(AVG(duration_seconds), 0)::double precision AS "avgDurationSeconds"
        FROM sessions_log
        WHERE (started_at AT TIME ZONE 'UTC')::date = ${date}::date
      `,
      this.prisma.$queryRaw<NewUsersRow[]>`
        SELECT COUNT(*)::int AS "newUsers"
        FROM users
        WHERE (created_at AT TIME ZONE 'UTC')::date = ${date}::date
      `,
      this.topFilmsForDay(date),
    ]);

    const activity = activityRows[0] ?? {
      dau: 0,
      wau: 0,
      mau: 0,
      eventsCount: 0,
      viewUsers: 0,
      favoriteUsers: 0,
      favoriteAdds: 0,
    };
    const session = sessionRows[0] ?? { sessionsStarted: 0, avgDurationSeconds: 0 };
    const newUsers = newUserRows[0]?.newUsers ?? 0;
    const favoriteConversionRate =
      activity.viewUsers > 0 ? activity.favoriteUsers / activity.viewUsers : 0;

    const data = {
      dau: activity.dau,
      wau: activity.wau,
      mau: activity.mau,
      sessionsStarted: session.sessionsStarted,
      avgSessionDurationSeconds: Number(session.avgDurationSeconds ?? 0),
      eventsCount: activity.eventsCount,
      newUsers,
      viewUsers: activity.viewUsers,
      favoriteUsers: activity.favoriteUsers,
      favoriteAdds: activity.favoriteAdds,
      favoriteConversionRate,
      topFilms: topFilmRows as unknown as Prisma.InputJsonValue,
      computedAt: new Date(),
    };
    const dateValue = new Date(`${date}T00:00:00.000Z`);
    const row = await this.prisma.metricsDaily.upsert({
      where: { date: dateValue },
      create: { date: dateValue, ...data },
      update: data,
    });
    return this.toDto(row);
  }

  /**
   * Retention по недельным когортам регистрации:
   * size — сколько пользователей зарегистрировались на неделе;
   * retention[k] — доля из них, у которых была активность (activityEvents)
   * на k-й неделе после недели регистрации. Будущие недели — null.
   */
  async cohortRetention(weeks = 8) {
    const currentWeek = startOfWeekUtc(new Date());
    const firstWeek = addUtcDays(currentWeek, -(weeks - 1) * 7);

    const [userRows, eventRows] = await Promise.all([
      this.prisma.$queryRaw<UserDayRow[]>`
        SELECT id::text AS "id", to_char((created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS "day"
        FROM users
        WHERE created_at >= ${firstWeek}
      `,
      this.prisma.$queryRaw<EventDayRow[]>`
        SELECT DISTINCT user_id::text AS "userId",
               to_char((occurred_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS "day"
        FROM activity_events
        WHERE occurred_at >= ${firstWeek}
      `,
    ]);

    const activeByUser = new Map<string, Set<string>>();
    for (const row of eventRows) {
      const week = startOfWeekUtc(new Date(`${row.day}T00:00:00.000Z`)).toISOString();
      const set = activeByUser.get(row.userId) ?? new Set<string>();
      set.add(week);
      activeByUser.set(row.userId, set);
    }

    const cohorts = new Map<string, Set<string>>();
    for (const user of userRows) {
      const cohort = startOfWeekUtc(new Date(`${user.day}T00:00:00.000Z`)).toISOString();
      const set = cohorts.get(cohort) ?? new Set<string>();
      set.add(user.id);
      cohorts.set(cohort, set);
    }

    return Array.from(cohorts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([cohort, users]) => {
        const cohortStart = new Date(cohort);
        const size = users.size;
        const activeUsers: Array<number | null> = [];
        const retention: Array<number | null> = [];
        for (let offset = 0; offset < weeks; offset += 1) {
          const week = addUtcDays(cohortStart, offset * 7).toISOString();
          if (new Date(week) > currentWeek) {
            activeUsers.push(null);
            retention.push(null);
            continue;
          }
          const active = Array.from(users).filter((id) => activeByUser.get(id)?.has(week)).length;
          activeUsers.push(active);
          retention.push(size === 0 ? 0 : Math.round((active / size) * 1000) / 1000);
        }
        return { cohort: dayString(cohortStart), size, activeUsers, retention };
      });
  }

  private async topFilmsForDay(date: string) {
    const rows = await this.prisma.$queryRaw<TopFilmRow[]>`
      SELECT
        e.film_id::text AS "filmId",
        COUNT(*)::int AS "views",
        COALESCE(f.name_ru, f.name_en, f.name_original, 'Без названия') AS "title"
      FROM activity_events e
      LEFT JOIN films f ON f.kinopoisk_id = e.film_id
      WHERE e.type = 'view_film'
        AND e.film_id IS NOT NULL
        AND (e.occurred_at AT TIME ZONE 'UTC')::date = ${date}::date
      GROUP BY e.film_id, f.name_ru, f.name_en, f.name_original
      ORDER BY "views" DESC, e.film_id ASC
      LIMIT 10
    `;
    return rows.map((row) => ({
      filmId: bigIntToJson(BigInt(row.filmId)),
      title: row.title,
      views: row.views,
    }));
  }

  private async topFilmsForPeriod(from: Date, to: Date) {
    const rows = await this.prisma.$queryRaw<TopFilmRow[]>`
      SELECT
        e.film_id::text AS "filmId",
        COUNT(*)::int AS "views",
        COALESCE(f.name_ru, f.name_en, f.name_original, 'Без названия') AS "title"
      FROM activity_events e
      LEFT JOIN films f ON f.kinopoisk_id = e.film_id
      WHERE e.type = 'view_film'
        AND e.film_id IS NOT NULL
        AND (e.occurred_at AT TIME ZONE 'UTC')::date BETWEEN ${dayString(from)}::date AND ${dayString(to)}::date
      GROUP BY e.film_id, f.name_ru, f.name_en, f.name_original
      ORDER BY "views" DESC, e.film_id ASC
      LIMIT 10
    `;
    return rows.map((row) => ({
      filmId: bigIntToJson(BigInt(row.filmId)),
      title: row.title,
      views: row.views,
    }));
  }

  private toDto(row: {
    date: Date;
    dau: number;
    wau: number;
    mau: number;
    sessionsStarted: number;
    avgSessionDurationSeconds: number;
    eventsCount: number;
    newUsers: number;
    viewUsers: number;
    favoriteUsers: number;
    favoriteAdds: number;
    favoriteConversionRate: number;
    topFilms: Prisma.JsonValue | null;
    computedAt: Date;
  }) {
    return {
      date: dayString(row.date),
      dau: row.dau,
      wau: row.wau,
      mau: row.mau,
      sessionsStarted: row.sessionsStarted,
      avgSessionDurationSeconds: row.avgSessionDurationSeconds,
      eventsCount: row.eventsCount,
      newUsers: row.newUsers,
      viewUsers: row.viewUsers,
      favoriteUsers: row.favoriteUsers,
      favoriteAdds: row.favoriteAdds,
      favoriteConversionRate: row.favoriteConversionRate,
      topFilms: row.topFilms ?? [],
      computedAt: row.computedAt,
    };
  }
}

