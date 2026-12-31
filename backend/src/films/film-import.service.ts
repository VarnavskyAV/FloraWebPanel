import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FilmSource, Prisma } from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { pageArgs, pageResult } from '../common/pagination';
import { asRecord, asString, bigIntToJson, toBigIntId } from '../common/value-parsers';
import { FILM_ARRAY_MAP } from '../config/film-field-map';
import { PrismaService } from '../prisma/prisma.service';
import { FilmDiff, FilmForDiff, FILM_COLUMN_LABELS, diffFilm, normalizeFilmPayload, NormalizedFilm } from './film-normalizer';
import { FilmsService } from './films.service';
import { ImportLogQueryDto } from './dto/import.dto';

export type ImportAction = 'created' | 'updated' | 'unchanged' | 'failed';
export type ResyncMode = 'request' | 'kinopoisk_api' | 'stored_raw';

export interface ImportChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

export interface ImportItemResult {
  index: number;
  kinopoiskId: number | string | null;
  action: ImportAction;
  filmId?: string;
  title?: string | null;
  sourceVersion?: string;
  error?: string;
  warnings: string[];
  changes: ImportChange[];
  rawChanged?: boolean;
  countriesChanged?: boolean;
  genresChanged?: boolean;
  lockedFields?: string[];
  previousSourceVersion?: string | null;
  sourceVersionChanged?: boolean;
}

export interface ImportSummary {
  total: number;
  created: number;
  updated: number;
  unchanged: number;
  failed: number;
}

export interface ImportResult {
  dryRun: boolean;
  sourceVersion: string;
  summary: ImportSummary;
  items: ImportItemResult[];
}

export interface ImportOneOptions {
  actor: AuditActor;
  ip?: string;
  dryRun: boolean;
  sourceVersionOverride?: string;
}

interface ExistingFilm {
  id: string;
  source: FilmSource;
  fieldOverrides: string[];
  rawJson: unknown;
  sourceVersion: string | null;
  countries: Array<{ country: string }>;
  genres: Array<{ genre: string }>;
  [key: string]: unknown;
}

type ImportRecord = Record<string, unknown>;

@Injectable()
export class FilmImportService {
  private readonly logger = new Logger(FilmImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly films: FilmsService,
  ) {}

  /**
   * Импорт одного объекта или массива Кинопоиска.
   * Каждая строка обрабатывается независимо: ошибка одной не отменяет остальные.
   * dryRun=true возвращает preview diff без записи в БД и без лога импорта.
   */
  async importMany(body: unknown, opts: { actor: AuditActor; ip?: string; dryRun: boolean; sourceVersionOverride?: string }): Promise<ImportResult> {
    const rawItems = Array.isArray(body) ? body : body === undefined ? [] : [body];
    if (rawItems.length === 0) {
      throw new BadRequestException('JSON object or non-empty array of films is required');
    }
    const maxItems = this.config.get<number>('film.importMaxItems') ?? 500;
    if (rawItems.length > maxItems) {
      throw new BadRequestException(`Too many items in one import: ${rawItems.length} > ${maxItems}`);
    }

    const items: ImportItemResult[] = [];
    for (let index = 0; index < rawItems.length; index += 1) {
      items.push(await this.importOne(rawItems[index], index, { ...opts, dryRun: opts.dryRun }));
    }

    const summary: ImportSummary = {
      total: items.length,
      created: items.filter((item) => item.action === 'created').length,
      updated: items.filter((item) => item.action === 'updated').length,
      unchanged: items.filter((item) => item.action === 'unchanged').length,
      failed: items.filter((item) => item.action === 'failed').length,
    };
    const sourceVersion = opts.sourceVersionOverride ?? this.defaultSourceVersion();

    if (!opts.dryRun) {
      await this.audit.record({
        actor: opts.actor,
        action: 'films.import',
        entityType: 'film_import',
        metadata: { ...summary, dryRun: false, sourceVersion },
        ip: opts.ip,
      });
    }

    return { dryRun: opts.dryRun, sourceVersion, summary, items };
  }

  /**
   * Импорт/обновление одной карточки. Используется также Resync.
   * Вся работа с БД — в транзакции; лог ошибки пишется отдельно после отката.
   */
  async importOne(raw: unknown, index: number, opts: ImportOneOptions): Promise<ImportItemResult> {
    const record = asRecord(raw);
    const sourceVersionDefault = opts.sourceVersionOverride ?? this.defaultSourceVersion();
    if (!record) {
      return this.failed(raw, null, index, sourceVersionDefault, 'Элемент должен быть JSON-объектом', opts);
    }

    const kinopoiskId = toBigIntId(record.kinopoiskId);
    if (kinopoiskId === null) {
      return this.failed(raw, null, index, sourceVersionDefault, 'Обязательное поле kinopoiskId отсутствует или не является положительным целым', opts);
    }
    const normalized = normalizeFilmPayload(record);
    if (normalized.data.kinopoiskId === undefined) {
      return this.failed(raw, kinopoiskId, index, sourceVersionDefault, 'Некорректный kinopoiskId', opts);
    }
    const sourceVersion =
      opts.sourceVersionOverride ?? asString(record.sourceVersion, 128) ?? this.defaultSourceVersion();

    try {
      if (opts.dryRun) {
        const existing = await this.prisma.film.findFirst({
          where: { kinopoiskId },
          include: { countries: true, genres: true },
        });
        if (!existing) {
          return {
            index,
            kinopoiskId: bigIntToJson(kinopoiskId),
            action: 'created',
            title: this.titleFrom(normalized.data),
            sourceVersion,
            warnings: normalized.warnings,
            changes: this.changesForCreate(normalized),
            rawChanged: true,
            countriesChanged: normalized.countriesProvided,
            genresChanged: normalized.genresProvided,
            lockedFields: [],
          };
        }
        return this.previewUpdate(existing as ExistingFilm, normalized, record, sourceVersion, index, longId(kinopoiskId));
      }

      return await this.prisma.$transaction(
        async (tx) => {
          const existing = (await tx.film.findFirst({
            where: { kinopoiskId },
            include: { countries: true, genres: true },
          })) as ExistingFilm | null;
          const now = new Date();

          if (!existing) {
            const blocklist = await tx.contentBlocklist.findUnique({ where: { kinopoiskId } });
            const blockedByBlocklist = blocklist?.isActive === true;
            const createData = {
              ...normalized.data,
              rawJson: record as Prisma.InputJsonValue,
              source: FilmSource.KINOPOISK,
              sourceVersion,
              lastSyncAt: now,
              fieldOverrides: [],
              isBlocked: blockedByBlocklist,
              blockedReason: blockedByBlocklist
                ? asString(blocklist?.reason, 500) ?? 'Заблокировано блоклистом'
                : null,
              ...(normalized.countriesProvided
                ? { countries: { create: (normalized.countries ?? []).map((country) => ({ country })) } }
                : {}),
              ...(normalized.genresProvided
                ? { genres: { create: (normalized.genres ?? []).map((genre) => ({ genre })) } }
                : {}),
            } as unknown as Prisma.FilmCreateInput;
            const created = await tx.film.create({ data: createData });
            await tx.filmImportLog.create({
              data: {
                filmId: created.id,
                kinopoiskId,
                sourceVersion,
                payload: record as Prisma.InputJsonValue,
                action: 'created',
                rowIndex: index,
                importedBy: opts.actor.id,
              },
            });
            return {
              index,
              kinopoiskId: bigIntToJson(kinopoiskId),
              action: 'created' as const,
              filmId: created.id,
              title: this.titleFrom(normalized.data),
              sourceVersion,
              warnings: normalized.warnings,
              changes: this.changesForCreate(normalized),
              rawChanged: true,
              countriesChanged: normalized.countriesProvided,
              genresChanged: normalized.genresProvided,
              lockedFields: [],
            };
          }

          const diffInput = this.toDiffInput(existing);
          const diff = diffFilm(diffInput, normalized, record);
          const sourceVersionChanged = existing.sourceVersion !== sourceVersion;
          const meaningful =
            diff.rawChanged ||
            diff.changedFields.length > 0 ||
            diff.countriesChanged ||
            diff.genresChanged ||
            sourceVersionChanged;
          const action: ImportAction = meaningful ? 'updated' : 'unchanged';

          const updateData = {
            rawJson: record as Prisma.InputJsonValue,
            sourceVersion,
            lastSyncAt: now,
            ...diff.updates,
            ...(diff.countriesChanged
              ? {
                  countries: {
                    deleteMany: {},
                    create: (diff.countries ?? []).map((country) => ({ country })),
                  },
                }
              : {}),
            ...(diff.genresChanged
              ? {
                  genres: {
                    deleteMany: {},
                    create: (diff.genres ?? []).map((genre) => ({ genre })),
                  },
                }
              : {}),
          } as unknown as Prisma.FilmUpdateInput;

          await tx.film.update({ where: { id: existing.id }, data: updateData });
          await tx.filmImportLog.create({
            data: {
              filmId: existing.id,
              kinopoiskId,
              sourceVersion,
              payload: record as Prisma.InputJsonValue,
              action,
              rowIndex: index,
              importedBy: opts.actor.id,
            },
          });

          return {
            index,
            kinopoiskId: bigIntToJson(kinopoiskId),
            action,
            filmId: existing.id,
            title: this.titleFrom(normalized.data) ?? asString(existing.nameRu as string | null, 500) ?? null,
            sourceVersion,
            warnings: normalized.warnings,
            changes: this.diffToChanges(diff, diffInput),
            rawChanged: diff.rawChanged,
            countriesChanged: diff.countriesChanged,
            genresChanged: diff.genresChanged,
            lockedFields: diff.lockedFields,
            previousSourceVersion: existing.sourceVersion,
            sourceVersionChanged,
          };
        },
        { timeout: 20_000 },
      );
    } catch (error) {
      const message = (error instanceof Error ? error.message : 'Unknown import error').slice(0, 1000);
      this.logger.warn(`Film import failed at row ${index}: ${message}`);
      return this.failed(raw, kinopoiskId, index, sourceVersion, message, opts, normalized.warnings);
    }
  }

  async listLog(query: ImportLogQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const where: Prisma.FilmImportLogWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.kinopoiskId !== undefined ? { kinopoiskId: BigInt(query.kinopoiskId) } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.filmImportLog.findMany({
        where,
        orderBy: { importedAt: 'desc' },
        skip,
        take,
        include: {
          importer: { select: { id: true, email: true, nickname: true } },
          film: { select: { id: true, nameRu: true, nameEn: true, kinopoiskId: true } },
        },
      }),
      this.prisma.filmImportLog.count({ where }),
    ]);
    return pageResult(
      rows.map((row) => ({
        id: row.id,
        filmId: row.filmId,
        film: row.film
          ? {
              id: row.film.id,
              nameRu: row.film.nameRu,
              nameEn: row.film.nameEn,
              kinopoiskId: bigIntToJson(row.film.kinopoiskId),
            }
          : null,
        kinopoiskId: row.kinopoiskId === null ? null : bigIntToJson(row.kinopoiskId),
        sourceVersion: row.sourceVersion,
        payload: row.payload,
        action: row.action,
        error: row.error,
        rowIndex: row.rowIndex,
        importedAt: row.importedAt,
        importedBy: row.importedBy,
        importer: row.importer,
      })),
      total,
      page,
      limit,
    );
  }

  /**
   * Resync карточки:
   *  1) если в теле передан raw JSON — используем его;
   *  2) иначе, если задан KINOPOISK_API_TOKEN, пробуем получить свежий JSON из API;
   *  3) при неудаче/отсутствии токена — заново применяем FILM_FIELD_MAP к сохранённому raw_json.
   * Ручные правки защищены тем же diffFilm, что и при обычном импорте.
   */
  async resync(
    ref: string,
    body: unknown,
    opts: { actor: AuditActor; ip?: string },
  ): Promise<{ filmId: string; source: ResyncMode; warning: string | null; item: ImportItemResult }> {
    const filmId = await this.films.resolveFilmId(ref);
    if (!filmId) throw new NotFoundException('Film not found');
    const film = await this.prisma.film.findUniqueOrThrow({
      where: { id: filmId },
      select: { id: true, kinopoiskId: true, rawJson: true, sourceVersion: true },
    });

    const bodyRecord = asRecord(body);
    let requestedVersion: string | undefined;
    let payload: ImportRecord | null = null;
    let mode: ResyncMode = 'stored_raw';
    let warning: string | null = null;

    if (bodyRecord) {
      if ('sourceVersion' in bodyRecord) {
        requestedVersion = asString(bodyRecord.sourceVersion, 128) ?? undefined;
      }
      if ('raw' in bodyRecord && asRecord(bodyRecord.raw)) {
        payload = asRecord(bodyRecord.raw);
        mode = 'request';
      } else if (Object.keys(bodyRecord).some((key) => key !== 'sourceVersion')) {
        payload = bodyRecord;
        mode = 'request';
      }
    }

    const apiToken = this.config.get<string>('film.kinopoiskApiToken') ?? '';
    if (!payload && apiToken) {
      try {
        const baseUrl = this.config.getOrThrow<string>('film.kinopoiskApiBaseUrl');
        const response = await fetch(`${baseUrl}/api/v2.2/films/${film.kinopoiskId.toString()}`, {
          headers: { 'X-API-KEY': apiToken, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const json = asRecord(await response.json());
        if (!json) throw new Error('response is not a JSON object');
        payload = json;
        mode = 'kinopoisk_api';
      } catch (error) {
        warning = `Не удалось получить свежий JSON из Кинопоиска (${(error as Error).message}); применён сохранённый raw_json`;
        mode = 'stored_raw';
      }
    }

    if (!payload) {
      payload = asRecord(film.rawJson);
      if (!payload) {
        throw new BadRequestException('Film has no stored raw_json; pass the raw film JSON in the request body');
      }
    }

    const payloadKinopoiskId = toBigIntId(payload.kinopoiskId);
    if (payloadKinopoiskId !== null && payloadKinopoiskId !== film.kinopoiskId) {
      throw new BadRequestException('kinopoiskId in payload does not match the requested film');
    }
    if (payloadKinopoiskId === null) {
      payload = { ...payload, kinopoiskId: bigIntToJson(film.kinopoiskId) };
    }

    const versionOverride =
      requestedVersion ??
      (mode === 'stored_raw' ? film.sourceVersion ?? undefined : mode === 'kinopoisk_api' ? this.defaultSourceVersion() : undefined);

    const item = await this.importOne(payload, 0, {
      actor: opts.actor,
      ip: opts.ip,
      dryRun: false,
      sourceVersionOverride: versionOverride,
    });

    await this.audit.record({
      actor: opts.actor,
      action: 'film.resync',
      entityType: 'film',
      entityId: film.id,
      metadata: { mode, action: item.action, warning },
      ip: opts.ip,
    });

    return { filmId: film.id, source: mode, warning, item };
  }

  private previewUpdate(
    existing: ExistingFilm,
    normalized: NormalizedFilm,
    record: ImportRecord,
    sourceVersion: string,
    index: number,
    kinopoiskIdJson: number | string,
  ): ImportItemResult {
    const diffInput = this.toDiffInput(existing);
    const diff = diffFilm(diffInput, normalized, record);
    const sourceVersionChanged = existing.sourceVersion !== sourceVersion;
    const meaningful =
      diff.rawChanged ||
      diff.changedFields.length > 0 ||
      diff.countriesChanged ||
      diff.genresChanged ||
      sourceVersionChanged;
    return {
      index,
      kinopoiskId: kinopoiskIdJson,
      action: meaningful ? 'updated' : 'unchanged',
      filmId: existing.id,
      title: this.titleFrom(normalized.data) ?? asString(existing.nameRu as string | null, 500) ?? null,
      sourceVersion,
      warnings: normalized.warnings,
      changes: this.diffToChanges(diff, diffInput),
      rawChanged: diff.rawChanged,
      countriesChanged: diff.countriesChanged,
      genresChanged: diff.genresChanged,
      lockedFields: diff.lockedFields,
      previousSourceVersion: existing.sourceVersion,
      sourceVersionChanged,
    };
  }

  private async failed(
    raw: unknown,
    kinopoiskId: bigint | null,
    index: number,
    sourceVersion: string,
    message: string,
    opts: ImportOneOptions,
    warnings: string[] = [],
  ): Promise<ImportItemResult> {
    if (!opts.dryRun) {
      try {
        await this.prisma.filmImportLog.create({
          data: {
            kinopoiskId,
            sourceVersion,
            payload: this.toLogJson(raw),
            action: 'failed',
            error: message,
            rowIndex: index,
            importedBy: opts.actor.id,
          },
        });
      } catch (logError) {
        this.logger.error(`Could not write failed import log: ${(logError as Error).message}`);
      }
    }
    return {
      index,
      kinopoiskId: kinopoiskId === null ? null : bigIntToJson(kinopoiskId),
      action: 'failed',
      sourceVersion,
      error: message,
      warnings,
      changes: [],
    };
  }

  private changesForCreate(normalized: NormalizedFilm): ImportChange[] {
    const changes: ImportChange[] = Object.entries(normalized.data)
      .filter(([field]) => field !== 'kinopoiskId')
      .map(([field, to]) => ({
        field,
        label: FILM_COLUMN_LABELS[field] ?? field,
        from: null,
        to,
      }));
    if (normalized.countriesProvided) {
      changes.push({
        field: 'countries',
        label: FILM_ARRAY_MAP.countries.label,
        from: null,
        to: normalized.countries ?? [],
      });
    }
    if (normalized.genresProvided) {
      changes.push({
        field: 'genres',
        label: FILM_ARRAY_MAP.genres.label,
        from: null,
        to: normalized.genres ?? [],
      });
    }
    return changes;
  }

  private diffToChanges(diff: FilmDiff, existing: FilmForDiff): ImportChange[] {
    const changes: ImportChange[] = Object.entries(diff.updates).map(([field, to]) => ({
      field,
      label: FILM_COLUMN_LABELS[field] ?? field,
      from: existing[field] ?? null,
      to,
    }));
    if (diff.countriesChanged) {
      changes.push({
        field: 'countries',
        label: FILM_ARRAY_MAP.countries.label,
        from: existing.countries,
        to: diff.countries ?? [],
      });
    }
    if (diff.genresChanged) {
      changes.push({
        field: 'genres',
        label: FILM_ARRAY_MAP.genres.label,
        from: existing.genres,
        to: diff.genres ?? [],
      });
    }
    return changes;
  }

  private toDiffInput(existing: ExistingFilm): FilmForDiff {
    return {
      ...(existing as unknown as Record<string, unknown>),
      source: existing.source,
      fieldOverrides: existing.fieldOverrides,
      rawJson: existing.rawJson,
      countries: existing.countries.map((entry) => entry.country),
      genres: existing.genres.map((entry) => entry.genre),
    } as FilmForDiff;
  }

  private titleFrom(data: Record<string, unknown>): string | null {
    return (
      asString(data.nameRu, 500) ??
      asString(data.nameEn, 500) ??
      asString(data.nameOriginal, 500) ??
      null
    );
  }

  private toLogJson(raw: unknown): Prisma.InputJsonValue | undefined {
    if (raw === undefined) return undefined;
    if (raw === null) return Prisma.JsonNull as unknown as Prisma.InputJsonValue;
    return raw as Prisma.InputJsonValue;
  }

  private defaultSourceVersion(): string {
    return this.config.get<string>('film.sourceVersion') ?? 'kinopoiskapiunofficial.tech/v2.2';
  }
}

/** Возвращает bigint→JSON без потери точности для очень больших id. */
const longId = (value: bigint): number | string => bigIntToJson(value);

