import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  AllohaPageJob,
  AllohaQueueStatus,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { FilmImportService } from '../films/film-import.service';
import { PrismaService } from '../prisma/prisma.service';
import { AllohaApiClient, AllohaApiError } from './alloha-api.client';
import {
  ALLOHA_SOURCE_VERSION,
  MAX_ALLOHA_PAGE,
  isAllohaListType,
} from './alloha.constants';
import { normalizeAllohaFilm } from './alloha.normalizer';
import { AllohaSettingsService, AllohaSettingsView } from './alloha-settings.service';

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * Воркер Alloha.
 *
 * 1. Обрабатывает очередь страниц (PENDING → PROCESSING → DONE/FAILED). Одна страница — один
 *    запрос к списку Alloha и импорт до 30 фильмов через FilmImportService без отдельных запросов.
 * 2. Если включён авто-режим, раз в autoIntervalMinutes ставит в очередь следующие
 *    autoPagesPerRun страниц выбранного списка (movie/serial) и двигает курсор.
 * 3. При достижении конца списка (next_page = null или ошибка "not movies") авто-режим
 *    останавливается и курсор сбрасывается на первую страницу.
 */
@Injectable()
export class AllohaQueueWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AllohaQueueWorker.name);
  private running = false;
  private queuedWake = false;
  private startupTimer: NodeJS.Timeout | null = null;
  private warnedNoToken = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AllohaSettingsService,
    private readonly alloha: AllohaApiClient,
    private readonly imports: FilmImportService,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      // Задача, прерванная рестартом, иначе навсегда осталась бы в PROCESSING.
      const reset = await this.prisma.allohaPageJob.updateMany({
        where: { status: AllohaQueueStatus.PROCESSING },
        data: {
          status: AllohaQueueStatus.PENDING,
          lastError: 'Загрузка страницы была прервана перезапуском сервера и будет повторена',
          startedAt: null,
          nextAttemptAt: new Date(),
        },
      });
      if (reset.count > 0) this.logger.warn(`Requeued ${reset.count} interrupted Alloha page job(s)`);
    } catch (error) {
      this.logger.warn(`Could not reset interrupted Alloha jobs: ${this.errorMessage(error)}`);
    }
    this.startupTimer = setTimeout(() => {
      this.startupTimer = null;
      void this.tick();
    }, 5000);
  }

  onModuleDestroy(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
  }

  /** Разбудить воркер сразу после ручного добавления страниц или сохранения настроек. */
  wake(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.running) {
      this.queuedWake = true;
      return;
    }
    void this.tick();
  }

  @Cron('* * * * *')
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.tickInternal();
    } catch (error) {
      this.logger.warn(`Alloha queue tick failed: ${this.errorMessage(error)}`);
    } finally {
      this.running = false;
      if (this.queuedWake) {
        this.queuedWake = false;
        setTimeout(() => void this.tick(), 1000);
      }
    }
  }

  private async tickInternal(): Promise<void> {
    let config = await this.settings.getEffective();
    if (!config.token) {
      if (!this.warnedNoToken) {
        this.warnedNoToken = true;
        this.logger.warn('Alloha queue has pending work or auto mode, but the API token is empty');
      }
      return;
    }
    this.warnedNoToken = false;

    if (config.autoEnabled) {
      try {
        config = await this.planAuto(config);
      } catch (error) {
        this.logger.warn(`Alloha auto planning failed: ${this.errorMessage(error)}`);
      }
    }

    const startedAt = new Date();
    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    let stop = false;

    // Обрабатываем все готовые страницы подряд, а не по одной порции за тик:
    // так ручная очередь из десятков страниц проходит без минутных простоев.
    while (!stop) {
      const now = new Date();
      const due = await this.prisma.allohaPageJob.findMany({
        where: { status: AllohaQueueStatus.PENDING, nextAttemptAt: { lte: now } },
        // Страницы одной порции создаются почти одновременно, поэтому внутри неё идём по номеру.
        orderBy: [{ createdAt: 'asc' }, { page: 'asc' }, { id: 'asc' }],
        take: 25,
      });
      if (due.length === 0) break;

      for (let index = 0; index < due.length; index += 1) {
        const claimed = await this.claim(due[index].id);
        if (!claimed) continue;
        processed += 1;
        try {
          await this.processPage(claimed, config);
          succeeded += 1;
        } catch (error) {
          failed += 1;
          await this.markFailure(claimed.id, claimed.attempts, error, config);
          if (error instanceof AllohaApiError && error.code === 'invalid_token') {
            if (config.autoEnabled) {
              await this.settings.stopAuto(
                'Alloha отклонил токен. Авто-режим остановлен; проверьте токен в настройках Alloha.',
              );
            }
            stop = true;
            break;
          }
        }
        if (index < due.length - 1) await sleep(config.autoDelayMs);
      }
    }

    if (processed > 0) {
      await this.writeBatchAudit(startedAt, processed, succeeded, failed);
      this.logger.log(
        `Alloha queue batch finished: processed=${processed}, success=${succeeded}, failed=${failed}`,
      );
    }
  }

  /**
   * Авто-режим: раз в интервал ставит в очередь следующую порцию страниц и двигает курсор.
   * Существующие PENDING/PROCESSING не дублируются, DONE/FAILED перезапрашиваются при повторном
   * прохождении каталога.
   */
  private async planAuto(config: AllohaSettingsView): Promise<AllohaSettingsView> {
    const nowMs = Date.now();
    const intervalMs = config.autoIntervalMinutes * 60_000;
    if (config.lastAutoRunAt && nowMs - config.lastAutoRunAt.getTime() < intervalMs) return config;

    const fromPage = Math.max(1, config.autoNextPage);
    if (fromPage > MAX_ALLOHA_PAGE) {
      await this.settings.stopAuto(
        `Достигнут максимальный номер страницы (${MAX_ALLOHA_PAGE}). Авто-режим остановлен.`,
      );
      return this.settings.getEffective();
    }

    const pages: number[] = [];
    for (let index = 0; index < config.autoPagesPerRun; index += 1) {
      const page = fromPage + index;
      if (page > MAX_ALLOHA_PAGE) break;
      pages.push(page);
    }
    if (pages.length === 0) return config;

    const list = config.autoList;
    const existing = await this.prisma.allohaPageJob.findMany({
      where: { listType: list, page: { in: pages } },
      select: { id: true, page: true, status: true },
    });
    const existingByPage = new Map(existing.map((row) => [row.page, row]));
    const now = new Date();
    let enqueued = 0;
    let skipped = 0;

    for (const page of pages) {
      const current = existingByPage.get(page);
      if (!current) {
        try {
          await this.prisma.allohaPageJob.create({
            data: {
              listType: list,
              page,
              status: AllohaQueueStatus.PENDING,
              autoGenerated: true,
              requestedBy: null,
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
      if (
        current.status === AllohaQueueStatus.PENDING ||
        current.status === AllohaQueueStatus.PROCESSING
      ) {
        skipped += 1;
        continue;
      }
      const reset = await this.prisma.allohaPageJob.updateMany({
        where: {
          id: current.id,
          status: { in: [AllohaQueueStatus.DONE, AllohaQueueStatus.FAILED] },
        },
        data: {
          status: AllohaQueueStatus.PENDING,
          autoGenerated: true,
          attempts: 0,
          lastError: null,
          requestedBy: null,
          nextAttemptAt: now,
          startedAt: null,
          finishedAt: null,
          fetchedCount: 0,
          createdCount: 0,
          updatedCount: 0,
          unchangedCount: 0,
          failedCount: 0,
          skippedCount: 0,
          nextPage: null,
          prevPage: null,
          endOfList: false,
        },
      });
      enqueued += reset.count;
      skipped += reset.count === 0 ? 1 : 0;
    }

    const updated = await this.settings.markAutoPlanned(fromPage + pages.length, now);
    const actor = await this.resolveActor(null);
    if (actor) {
      await this.audit.record({
        actor,
        action: 'alloha.queue.auto_enqueue',
        entityType: 'alloha_page_queue',
        metadata: {
          list,
          fromPage,
          pages: pages.length,
          nextPage: fromPage + pages.length,
          enqueued,
          skipped,
        },
      });
    }
    return updated;
  }

  private async claim(id: string): Promise<AllohaPageJob | null> {
    const now = new Date();
    const claimed = await this.prisma.allohaPageJob.updateMany({
      where: { id, status: AllohaQueueStatus.PENDING },
      data: {
        status: AllohaQueueStatus.PROCESSING,
        attempts: { increment: 1 },
        lastError: null,
        startedAt: now,
        finishedAt: null,
      },
    });
    if (claimed.count === 0) return null;
    return this.prisma.allohaPageJob.findUnique({ where: { id } });
  }

  private async processPage(job: AllohaPageJob, config: AllohaSettingsView): Promise<void> {
    const actor = await this.resolveActor(job.requestedBy);
    if (!actor) throw new Error('No active admin/requester found to attribute the import');
    if (!isAllohaListType(job.listType)) {
      throw new Error(`Unknown Alloha list type: ${job.listType}`);
    }

    const page = await this.alloha.fetchListPage(config.token, job.listType, job.page);

    if (page.exhausted) {
      await this.prisma.allohaPageJob.update({
        where: { id: job.id },
        data: {
          status: AllohaQueueStatus.DONE,
          fetchedCount: 0,
          createdCount: 0,
          updatedCount: 0,
          unchangedCount: 0,
          failedCount: 0,
          skippedCount: 0,
          nextPage: null,
          prevPage: null,
          endOfList: true,
          lastError: null,
          finishedAt: new Date(),
          nextAttemptAt: new Date(),
        },
      });
      await this.handleEndOfList(job);
      return;
    }

    const payloads: Record<string, unknown>[] = [];
    let skipped = 0;
    for (const item of page.items) {
      const normalized = normalizeAllohaFilm(item);
      if (!normalized) {
        skipped += 1;
        continue;
      }
      payloads.push(normalized);
    }

    const result =
      payloads.length > 0
        ? await this.imports.importMany(payloads, {
            actor,
            dryRun: false,
            sourceVersionOverride: ALLOHA_SOURCE_VERSION,
          })
        : null;

    const summary = result?.summary ?? {
      total: 0,
      created: 0,
      updated: 0,
      unchanged: 0,
      failed: 0,
    };

    // Если не импортировался ни один фильм (например, сбой БД) — даём задаче повториться.
    if (payloads.length > 0 && summary.failed === payloads.length) {
      const firstError = result?.items.find((item) => item.action === 'failed')?.error;
      throw new Error(
        `Не удалось импортировать ни один фильм со страницы: ${firstError ?? 'unknown error'}`,
      );
    }

    let partialError: string | null = null;
    if (summary.failed > 0) {
      const firstError = result?.items.find((item) => item.action === 'failed')?.error;
      partialError = `${summary.failed} фильм(ов) не импортировано: ${firstError ?? 'см. журнал импорта'}`.slice(
        0,
        1000,
      );
    }

    const endOfList = page.nextPage === null;
    await this.prisma.allohaPageJob.update({
      where: { id: job.id },
      data: {
        status: AllohaQueueStatus.DONE,
        fetchedCount: page.items.length,
        createdCount: summary.created,
        updatedCount: summary.updated,
        unchangedCount: summary.unchanged,
        failedCount: summary.failed,
        skippedCount: skipped,
        nextPage: page.nextPage,
        prevPage: page.prevPage,
        endOfList,
        lastError: partialError,
        finishedAt: new Date(),
        nextAttemptAt: new Date(),
      },
    });

    if (endOfList) await this.handleEndOfList(job);
  }

  private async handleEndOfList(job: AllohaPageJob): Promise<void> {
    const effective = await this.settings.getEffective();
    if (
      !job.autoGenerated ||
      effective.autoList !== job.listType ||
      !effective.autoEnabled
    ) {
      return;
    }

    await this.settings.stopAuto(
      `Достигнут конец списка «${job.listType}» на странице ${job.page}. Авто-режим остановлен, курсор сброшен на страницу 1.`,
    );
    // Авто-режим мог успеть поставить в очередь страницы за пределами каталога — убираем их.
    await this.prisma.allohaPageJob.deleteMany({
      where: {
        listType: job.listType,
        page: { gt: job.page },
        autoGenerated: true,
        status: { in: [AllohaQueueStatus.PENDING, AllohaQueueStatus.FAILED] },
      },
    });
    this.logger.log(`Alloha auto mode stopped at the end of list "${job.listType}" (page ${job.page})`);
  }

  private async markFailure(
    id: string,
    attempts: number,
    error: unknown,
    config: AllohaSettingsView,
  ): Promise<void> {
    const finalAttempt = attempts >= config.autoMaxAttempts;
    const message = this.errorMessage(error).slice(0, 1000);
    await this.prisma.allohaPageJob.update({
      where: { id },
      data: {
        status: finalAttempt ? AllohaQueueStatus.FAILED : AllohaQueueStatus.PENDING,
        lastError: message,
        finishedAt: finalAttempt ? new Date() : null,
        nextAttemptAt: finalAttempt
          ? new Date()
          : new Date(Date.now() + Math.min(attempts, 12) * 5 * 60_000),
      },
    });
  }

  private async resolveActor(requestedBy: string | null): Promise<AuditActor | undefined> {
    if (requestedBy) {
      const requester = await this.prisma.user.findUnique({
        where: { id: requestedBy },
        select: { id: true, email: true, status: true },
      });
      if (requester && requester.status === UserStatus.ACTIVE) {
        return { id: requester.id, email: requester.email };
      }
    }
    const admin = await this.prisma.user.findFirst({
      where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
      orderBy: { createdAt: 'asc' },
      select: { id: true, email: true },
    });
    return admin ?? undefined;
  }

  private async writeBatchAudit(
    startedAt: Date,
    processed: number,
    succeeded: number,
    failed: number,
  ): Promise<void> {
    const actor = await this.resolveActor(null);
    if (!actor) return;
    await this.audit.record({
      actor,
      action: 'alloha.queue.process',
      entityType: 'alloha_page_queue',
      metadata: { processed, succeeded, failed, startedAt: startedAt.toISOString() },
    });
  }

  private errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'string') return error;
    if (error && typeof error === 'object' && 'message' in error) {
      const message = (error as { message?: unknown }).message;
      if (typeof message === 'string') return message;
    }
    return 'Unknown Alloha import error';
  }
}
