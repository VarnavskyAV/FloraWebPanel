import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  KinopoiskQueueStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { FilmImportService } from '../films/film-import.service';
import { PrismaService } from '../prisma/prisma.service';
import { KinopoiskApiClient } from './kinopoisk-api.client';
import { KinopoiskSettingsService, KinopoiskSettingsView } from './kinopoisk-settings.service';

const TICK_MS = 60_000;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * Автоматический воркер очереди Kinopoisk.
 *
 * Каждую минуту проверяет: включён ли autoEnabled, прошёл ли autoIntervalMinutes с прошлого запуска,
 * есть ли готовые к обработке PENDING-задачи. За один запуск берёт не больше autoBatchSize задач,
 * между запросами к внешнему API выдерживает autoDelayMs. Ошибка одной задачи не останавливает батч.
 * При ошибке задача возвращается в PENDING до autoMaxAttempts, затем становится FAILED.
 */
@Injectable()
export class KinopoiskQueueWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(KinopoiskQueueWorker.name);
  private running = false;
  private startupTimer: NodeJS.Timeout | null = null;
  private warnedNoKey = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: KinopoiskSettingsService,
    private readonly kinopoisk: KinopoiskApiClient,
    private readonly imports: FilmImportService,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      // Если backend перезапустился посреди задачи, PROCESSING остался бы навсегда.
      const reset = await this.prisma.kinopoiskQueueItem.updateMany({
        where: { status: KinopoiskQueueStatus.PROCESSING },
        data: {
          status: KinopoiskQueueStatus.PENDING,
          lastError: 'Загрузка была прервана перезапуском сервера и будет повторена',
          startedAt: null,
          nextAttemptAt: new Date(),
        },
      });
      if (reset.count > 0) this.logger.warn(`Requeued ${reset.count} interrupted Kinopoisk job(s)`);
    } catch (error) {
      this.logger.warn(`Could not reset interrupted Kinopoisk jobs: ${this.errorMessage(error)}`);
    }
    // Не блокируем старт API; первый тик — после инициализации приложения.
    this.startupTimer = setTimeout(() => {
      void this.tick();
    }, 5000);
  }

  onModuleDestroy(): void {
    if (this.startupTimer) clearTimeout(this.startupTimer);
  }

  @Cron('* * * * *')
  async tick(): Promise<void> {
    if (this.running) return;
    try {
      await this.tickInternal();
    } catch (error) {
      this.logger.warn(`Kinopoisk queue tick failed: ${this.errorMessage(error)}`);
    }
  }

  private async tickInternal(): Promise<void> {
    const config = await this.settings.getEffective();
    if (!config.autoEnabled) return;

    if (!this.kinopoisk.isConfigured()) {
      if (!this.warnedNoKey) {
        this.warnedNoKey = true;
        this.logger.warn('Kinopoisk auto queue is enabled but KINOPOISK_API_TOKEN is empty');
      }
      return;
    }
    this.warnedNoKey = false;

    const now = Date.now();
    const intervalMs = config.autoIntervalMinutes * 60_000;
    if (config.lastAutoRunAt && now - config.lastAutoRunAt.getTime() < intervalMs) return;

    const due = await this.prisma.kinopoiskQueueItem.findMany({
      where: { status: KinopoiskQueueStatus.PENDING, nextAttemptAt: { lte: new Date(now) } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: config.autoBatchSize,
    });
    if (due.length === 0) return;

    this.running = true;
    const startedAt = new Date();
    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    try {
      for (let index = 0; index < due.length; index += 1) {
        const claimed = await this.claim(due[index].id);
        if (!claimed) continue;
        processed += 1;
        try {
          await this.processOne(claimed, config);
          succeeded += 1;
        } catch (error) {
          failed += 1;
          await this.markFailure(claimed.id, claimed.attempts, error, config);
        }
        if (index < due.length - 1) await sleep(config.autoDelayMs);
      }
      await this.settings.markAutoRun(new Date());
      await this.writeBatchAudit(startedAt, processed, succeeded, failed);
      this.logger.log(`Kinopoisk auto batch finished: processed=${processed}, success=${succeeded}, failed=${failed}`);
    } finally {
      this.running = false;
    }
  }

  private async claim(id: string) {
    const now = new Date();
    const claimed = await this.prisma.kinopoiskQueueItem.updateMany({
      where: { id, status: KinopoiskQueueStatus.PENDING },
      data: {
        status: KinopoiskQueueStatus.PROCESSING,
        attempts: { increment: 1 },
        lastError: null,
        startedAt: now,
        finishedAt: null,
      },
    });
    if (claimed.count === 0) return null;
    return this.prisma.kinopoiskQueueItem.findUnique({ where: { id } });
  }

  private async processOne(job: { id: string; kinopoiskId: bigint; requestedBy: string | null }, _config: KinopoiskSettingsView): Promise<void> {
    const actor = await this.resolveActor(job.requestedBy);
    if (!actor) throw new Error('No active admin/requester found to attribute the import');

    const payload = await this.kinopoisk.fetchFilm(job.kinopoiskId);
    const item = await this.imports.importOne(payload, 0, { actor, dryRun: false });
    if (item.action === 'failed') {
      throw new Error(item.error || 'Film import failed');
    }
    await this.prisma.kinopoiskQueueItem.update({
      where: { id: job.id },
      data: {
        status: KinopoiskQueueStatus.DONE,
        filmId: item.filmId ?? null,
        lastError: null,
        finishedAt: new Date(),
        nextAttemptAt: new Date(),
      },
    });
  }

  private async markFailure(
    id: string,
    attempts: number,
    error: unknown,
    config: KinopoiskSettingsView,
  ): Promise<void> {
    const finalAttempt = attempts >= config.autoMaxAttempts;
    const message = this.errorMessage(error).slice(0, 1000);
    await this.prisma.kinopoiskQueueItem.update({
      where: { id },
      data: {
        status: finalAttempt ? KinopoiskQueueStatus.FAILED : KinopoiskQueueStatus.PENDING,
        lastError: message,
        finishedAt: finalAttempt ? new Date() : null,
        // 5, 10, 15… минут между попытками; не зависит от интервала авто-режима.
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

  private async writeBatchAudit(startedAt: Date, processed: number, succeeded: number, failed: number): Promise<void> {
    const actor = await this.resolveActor(null);
    if (!actor) return;
    await this.audit.record({
      actor,
      action: 'kinopoisk.queue.process',
      entityType: 'kinopoisk_queue',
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
    return 'Unknown Kinopoisk import error';
  }
}
