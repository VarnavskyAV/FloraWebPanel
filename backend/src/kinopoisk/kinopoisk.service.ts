import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  KinopoiskQueueStatus,
  Prisma,
} from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { pageArgs, pageResult } from '../common/pagination';
import { bigIntToJson } from '../common/value-parsers';
import { FilmImportService, ImportResult } from '../films/film-import.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ApiKinopoiskQueueStatus,
  EnqueueKinopoiskDto,
  KINOPOISK_QUEUE_STATUSES,
  KinopoiskQueueQueryDto,
} from './dto/kinopoisk-queue.dto';
import { KinopoiskApiClient } from './kinopoisk-api.client';
import { KinopoiskSettingsService } from './kinopoisk-settings.service';

const MAX_ENQUEUE = 5000;

const QUEUE_ITEM_INCLUDE = {
  film: { select: { id: true, nameRu: true, nameEn: true, kinopoiskId: true } },
  requester: { select: { id: true, email: true, nickname: true } },
} satisfies Prisma.KinopoiskQueueItemInclude;

type QueueItemWithRelations = Prisma.KinopoiskQueueItemGetPayload<{ include: typeof QUEUE_ITEM_INCLUDE }>;

@Injectable()
export class KinopoiskService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: KinopoiskSettingsService,
    private readonly kinopoisk: KinopoiskApiClient,
    private readonly imports: FilmImportService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Ручной режим: сразу запросить карточку у kinopoiskapiunofficial.tech.
   * dryRun=true возвращает preview diff и ничего не записывает в БД.
   */
  async fetchManual(
    kinopoiskId: bigint,
    opts: { dryRun: boolean; actor: AuditActor; ip?: string },
  ): Promise<ImportResult> {
    const payload = await this.kinopoisk.fetchFilm(kinopoiskId);
    const result = await this.imports.importMany(payload, {
      actor: opts.actor,
      ip: opts.ip,
      dryRun: opts.dryRun,
    });
    if (!opts.dryRun) {
      const item = result.items[0];
      if (item?.filmId) {
        // Если этот фильм уже стоял в PENDING-очереди, ручная загрузка закрывает задачу,
        // чтобы авто-воркер не запрашивал его повторно.
        await this.prisma.kinopoiskQueueItem.updateMany({
          where: { kinopoiskId, status: KinopoiskQueueStatus.PENDING },
          data: {
            status: KinopoiskQueueStatus.DONE,
            filmId: item.filmId,
            lastError: null,
            finishedAt: new Date(),
          },
        });
      }
      await this.audit.record({
        actor: opts.actor,
        action: 'kinopoisk.fetch',
        entityType: 'film',
        entityId: item?.filmId ?? null,
        metadata: { kinopoiskId: Number(kinopoiskId), action: item?.action ?? 'failed' },
        ip: opts.ip,
      });
    }
    return result;
  }

  /**
   * Постановка kinopoiskId в очередь. Очередь обрабатывается автоматически
   * (KinopoiskQueueWorker) либо вручную через ручной fetch конкретного ID.
   */
  async enqueue(dto: EnqueueKinopoiskDto = {}, actor: AuditActor, ip?: string) {
    const ids = new Set<string>();
    for (const value of dto.kinopoiskIds ?? []) ids.add(String(value));

    if (dto.from !== undefined || dto.to !== undefined) {
      if (dto.from === undefined || dto.to === undefined) {
        throw new BadRequestException('Both "from" and "to" must be provided for a range');
      }
      if (dto.from > dto.to) throw new BadRequestException('"from" must be less than or equal to "to"');
      if (dto.to - dto.from + 1 > MAX_ENQUEUE) {
        throw new BadRequestException(`A range must not contain more than ${MAX_ENQUEUE} kinopoiskId`);
      }
      for (let id = dto.from; id <= dto.to; id += 1) ids.add(String(id));
    }
    if (ids.size === 0) {
      throw new BadRequestException('Pass a non-empty kinopoiskIds array or a from/to range');
    }
    if (ids.size > MAX_ENQUEUE) {
      throw new BadRequestException(`At most ${MAX_ENQUEUE} kinopoiskId can be enqueued at once`);
    }

    const values = Array.from(ids).map((id) => BigInt(id));
    const existing = await this.prisma.kinopoiskQueueItem.findMany({
      where: { kinopoiskId: { in: values } },
      select: { id: true, kinopoiskId: true, status: true },
    });
    const existingByKey = new Map(existing.map((row) => [row.kinopoiskId.toString(), row]));
    const refetch = dto.refetch === true;
    const now = new Date();
    let enqueued = 0;
    let skipped = 0;

    for (const value of values) {
      const key = value.toString();
      const current = existingByKey.get(key);
      if (!current) {
        try {
          await this.prisma.kinopoiskQueueItem.create({
            data: {
              kinopoiskId: value,
              status: KinopoiskQueueStatus.PENDING,
              requestedBy: actor.id,
              nextAttemptAt: now,
            },
          });
          enqueued += 1;
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            skipped += 1;
          } else {
            throw error;
          }
        }
        continue;
      }
      if (current.status === KinopoiskQueueStatus.PROCESSING || !refetch) {
        skipped += 1;
        continue;
      }
      const reset = await this.prisma.kinopoiskQueueItem.updateMany({
        where: { id: current.id, status: { not: KinopoiskQueueStatus.PROCESSING } },
        data: {
          status: KinopoiskQueueStatus.PENDING,
          attempts: 0,
          lastError: null,
          filmId: null,
          requestedBy: actor.id,
          nextAttemptAt: now,
          startedAt: null,
          finishedAt: null,
        },
      });
      enqueued += reset.count;
      skipped += reset.count === 0 ? 1 : 0;
    }

    const result = { requested: values.length, enqueued, skipped, refetch };
    if (enqueued > 0) {
      await this.audit.record({
        actor,
        action: 'kinopoisk.queue.enqueue',
        entityType: 'kinopoisk_queue',
        metadata: result,
        ip,
      });
    }
    return result;
  }

  async listQueue(query: KinopoiskQueueQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const where: Prisma.KinopoiskQueueItemWhereInput = {
      ...(query.status ? { status: this.statusFromApi(query.status) } : {}),
      ...(query.kinopoiskId !== undefined ? { kinopoiskId: BigInt(query.kinopoiskId) } : {}),
    };
    const [rows, total, pending, processing, done, failed] = await Promise.all([
      this.prisma.kinopoiskQueueItem.findMany({
        where,
        include: QUEUE_ITEM_INCLUDE,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip,
        take,
      }),
      this.prisma.kinopoiskQueueItem.count({ where }),
      this.prisma.kinopoiskQueueItem.count({ where: { status: KinopoiskQueueStatus.PENDING } }),
      this.prisma.kinopoiskQueueItem.count({ where: { status: KinopoiskQueueStatus.PROCESSING } }),
      this.prisma.kinopoiskQueueItem.count({ where: { status: KinopoiskQueueStatus.DONE } }),
      this.prisma.kinopoiskQueueItem.count({ where: { status: KinopoiskQueueStatus.FAILED } }),
    ]);

    return {
      ...pageResult(rows.map((row) => this.toQueueItem(row)), total, page, limit),
      counts: { pending, processing, done, failed },
    };
  }

  async retry(id: string, actor: AuditActor, ip?: string) {
    const item = await this.prisma.kinopoiskQueueItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Queue item not found');
    if (item.status === KinopoiskQueueStatus.PROCESSING) {
      throw new BadRequestException('Queue item is being processed right now');
    }
    await this.prisma.kinopoiskQueueItem.update({
      where: { id },
      data: {
        status: KinopoiskQueueStatus.PENDING,
        attempts: 0,
        lastError: null,
        filmId: null,
        nextAttemptAt: new Date(),
        startedAt: null,
        finishedAt: null,
      },
    });
    await this.audit.record({
      actor,
      action: 'kinopoisk.queue.retry',
      entityType: 'kinopoisk_queue',
      entityId: id,
      metadata: { kinopoiskId: bigIntToJson(item.kinopoiskId) },
      ip,
    });
    return this.getQueueItem(id);
  }

  async remove(id: string, actor: AuditActor, ip?: string) {
    const item = await this.prisma.kinopoiskQueueItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Queue item not found');
    if (item.status === KinopoiskQueueStatus.PROCESSING) {
      throw new BadRequestException('Queue item is being processed right now');
    }
    await this.prisma.kinopoiskQueueItem.delete({ where: { id } });
    await this.audit.record({
      actor,
      action: 'kinopoisk.queue.remove',
      entityType: 'kinopoisk_queue',
      entityId: id,
      metadata: { kinopoiskId: bigIntToJson(item.kinopoiskId) },
      ip,
    });
    return { deleted: true };
  }

  private async getQueueItem(id: string) {
    const row = await this.prisma.kinopoiskQueueItem.findUnique({
      where: { id },
      include: QUEUE_ITEM_INCLUDE,
    });
    if (!row) throw new NotFoundException('Queue item not found');
    return this.toQueueItem(row);
  }

  private toQueueItem(row: QueueItemWithRelations) {
    return {
      id: row.id,
      kinopoiskId: bigIntToJson(row.kinopoiskId),
      status: this.statusToApi(row.status),
      attempts: row.attempts,
      lastError: row.lastError,
      filmId: row.filmId,
      film: row.film
        ? {
            id: row.film.id,
            nameRu: row.film.nameRu,
            nameEn: row.film.nameEn,
            kinopoiskId: bigIntToJson(row.film.kinopoiskId),
          }
        : null,
      requestedBy: row.requestedBy,
      requester: row.requester,
      nextAttemptAt: row.nextAttemptAt,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private statusFromApi(status: ApiKinopoiskQueueStatus): KinopoiskQueueStatus {
    return status.toUpperCase() as KinopoiskQueueStatus;
  }

  private statusToApi(status: KinopoiskQueueStatus): ApiKinopoiskQueueStatus {
    if (!KINOPOISK_QUEUE_STATUSES.includes(status.toLowerCase() as ApiKinopoiskQueueStatus)) {
      throw new Error(`Unknown Kinopoisk queue status: ${status}`);
    }
    return status.toLowerCase() as ApiKinopoiskQueueStatus;
  }
}
