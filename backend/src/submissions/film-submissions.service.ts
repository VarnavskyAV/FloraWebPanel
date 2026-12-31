import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FilmSubmissionStatus, Prisma } from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { pageArgs, pageResult } from '../common/pagination';
import { asRecord, bigIntToJson, toBigIntId } from '../common/value-parsers';
import { FilmImportService, ImportResult } from '../films/film-import.service';
import { KinopoiskApiClient } from '../kinopoisk/kinopoisk-api.client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminSubmissionsQueryDto,
  ApiFilmSubmissionStatus,
  ApproveFilmSubmissionDto,
  CreateFilmSubmissionDto,
  MySubmissionsQueryDto,
  RejectFilmSubmissionDto,
} from './dto/film-submission.dto';

const MAX_PAYLOAD_BYTES = 256 * 1024;
const MAX_PENDING_PER_USER = 20;

const SUBMISSION_INCLUDE = {
  submitter: { select: { id: true, email: true, nickname: true } },
  reviewer: { select: { id: true, email: true, nickname: true } },
  film: { select: { id: true, nameRu: true, nameEn: true, kinopoiskId: true } },
} satisfies Prisma.FilmSubmissionInclude;

type SubmissionRow = Prisma.FilmSubmissionGetPayload<{ include: typeof SUBMISSION_INCLUDE }>;

/**
 * Пользовательские заявки на фильмы.
 * Пользователь ничего не пишет в films напрямую: он создаёт PENDING-заявку,
 * администратор/модератор проверяет её и импортирует через FilmImportService.
 */
@Injectable()
export class FilmSubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly imports: FilmImportService,
    private readonly kinopoisk: KinopoiskApiClient,
    private readonly audit: AuditService,
  ) {}

  async create(userId: string, dto: CreateFilmSubmissionDto) {
    if (!dto) throw new BadRequestException('Request body is required');
    let kinopoiskId = dto.kinopoiskId !== undefined ? BigInt(dto.kinopoiskId) : null;
    let payload: Record<string, unknown> | null = null;

    if (dto.payload !== undefined) {
      payload = asRecord(dto.payload);
      if (!payload) throw new BadRequestException('payload must be a JSON object');
      if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_PAYLOAD_BYTES) {
        throw new BadRequestException('payload is too large (max 256 KB)');
      }
      const payloadId = toBigIntId(payload.kinopoiskId);
      if (payloadId === null) {
        throw new BadRequestException('payload must contain a positive integer kinopoiskId');
      }
      if (kinopoiskId !== null && kinopoiskId !== payloadId) {
        throw new BadRequestException('kinopoiskId and payload.kinopoiskId must match');
      }
      kinopoiskId = payloadId;
    }
    if (kinopoiskId === null) {
      throw new BadRequestException('Provide kinopoiskId and/or payload with kinopoiskId');
    }

    const duplicate = await this.prisma.filmSubmission.findFirst({
      where: {
        submittedBy: userId,
        kinopoiskId,
        status: FilmSubmissionStatus.PENDING,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException('This film already has a pending submission from you');
    }
    const pendingCount = await this.prisma.filmSubmission.count({
      where: { submittedBy: userId, status: FilmSubmissionStatus.PENDING },
    });
    if (pendingCount >= MAX_PENDING_PER_USER) {
      throw new BadRequestException(
        `Too many pending submissions (max ${MAX_PENDING_PER_USER}); wait for review`,
      );
    }

    const submission = await this.prisma.filmSubmission.create({
      data: {
        kinopoiskId,
        payload: payload === null ? Prisma.JsonNull : (payload as Prisma.InputJsonValue),
        note: dto.note?.trim() || null,
        submittedBy: userId,
      },
      include: SUBMISSION_INCLUDE,
    });
    return this.toDto(submission);
  }

  async listMine(userId: string, query: MySubmissionsQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const where: Prisma.FilmSubmissionWhereInput = { submittedBy: userId };
    const [rows, total] = await Promise.all([
      this.prisma.filmSubmission.findMany({
        where,
        include: SUBMISSION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.filmSubmission.count({ where }),
    ]);
    return pageResult(rows.map((row) => this.toDto(row)), total, page, limit);
  }

  async adminList(query: AdminSubmissionsQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const where: Prisma.FilmSubmissionWhereInput = query.status
      ? { status: this.statusFromApi(query.status) }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.filmSubmission.findMany({
        where,
        include: SUBMISSION_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.filmSubmission.count({ where }),
    ]);
    return pageResult(rows.map((row) => this.toDto(row)), total, page, limit);
  }

  async adminGet(id: string) {
    return this.toDto(await this.requireSubmission(id));
  }

  /**
   * Одобрение: payload (если он есть) импортируется как есть, иначе фильм запрашивается
   * у Kinopoisk API по kinopoiskId. Импорт идёт через FilmImportService со всеми защитами
   * ручных правок (fieldOverrides/source=manual).
   */
  async approve(
    id: string,
    dto: ApproveFilmSubmissionDto | undefined,
    actor: AuditActor,
    ip?: string,
  ): Promise<{ submission: ReturnType<FilmSubmissionsService['toDto']>; import: ImportResult }> {
    const submission = await this.requireSubmission(id);
    if (submission.status !== FilmSubmissionStatus.PENDING) {
      throw new BadRequestException('Submission has already been reviewed');
    }
    const comment = dto?.comment?.trim() || null;

    let payload = asRecord(submission.payload);
    if (!payload) {
      if (submission.kinopoiskId === null) {
        throw new BadRequestException('Submission has neither payload nor kinopoiskId');
      }
      payload = await this.kinopoisk.fetchFilm(submission.kinopoiskId);
    }
    const payloadId = toBigIntId(payload.kinopoiskId);
    if (
      submission.kinopoiskId !== null &&
      payloadId !== null &&
      payloadId !== submission.kinopoiskId
    ) {
      throw new BadRequestException('Submission payload kinopoiskId does not match the requested film');
    }

    const importResult = await this.imports.importMany(payload, {
      actor,
      ip,
      dryRun: false,
    });
    const item = importResult.items[0];
    if (!item || item.action === 'failed' || !item.filmId) {
      throw new BadRequestException(item?.error || 'Film could not be imported from this submission');
    }

    const claimed = await this.prisma.filmSubmission.updateMany({
      where: { id, status: FilmSubmissionStatus.PENDING },
      data: {
        status: FilmSubmissionStatus.APPROVED,
        filmId: item.filmId,
        reviewedBy: actor.id,
        reviewedAt: new Date(),
        reviewComment: comment,
      },
    });
    if (claimed.count === 0) {
      throw new BadRequestException('Submission has already been reviewed');
    }

    await this.audit.record({
      actor,
      action: 'film_submission.approve',
      entityType: 'film_submission',
      entityId: id,
      metadata: {
        kinopoiskId: submission.kinopoiskId === null ? item.kinopoiskId : bigIntToJson(submission.kinopoiskId),
        filmId: item.filmId,
        hasPayload: asRecord(submission.payload) !== null,
        importAction: item.action,
      },
      ip,
    });

    return { submission: await this.adminGet(id), import: importResult };
  }

  async reject(id: string, dto: RejectFilmSubmissionDto | undefined, actor: AuditActor, ip?: string) {
    const submission = await this.requireSubmission(id);
    if (submission.status !== FilmSubmissionStatus.PENDING) {
      throw new BadRequestException('Submission has already been reviewed');
    }
    const comment = dto?.comment?.trim() || null;
    await this.prisma.filmSubmission.update({
      where: { id },
      data: {
        status: FilmSubmissionStatus.REJECTED,
        reviewedBy: actor.id,
        reviewedAt: new Date(),
        reviewComment: comment,
      },
    });
    await this.audit.record({
      actor,
      action: 'film_submission.reject',
      entityType: 'film_submission',
      entityId: id,
      metadata: {
        kinopoiskId:
          submission.kinopoiskId === null ? null : bigIntToJson(submission.kinopoiskId),
        comment,
      },
      ip,
    });
    return this.adminGet(id);
  }

  private async requireSubmission(id: string) {
    const submission = await this.prisma.filmSubmission.findUnique({
      where: { id },
      include: SUBMISSION_INCLUDE,
    });
    if (!submission) throw new NotFoundException('Film submission not found');
    return submission;
  }

  private toDto(row: SubmissionRow) {
    return {
      id: row.id,
      kinopoiskId: row.kinopoiskId === null ? null : bigIntToJson(row.kinopoiskId),
      payload: row.payload ?? null,
      note: row.note,
      status: this.statusToApi(row.status),
      submittedBy: row.submittedBy,
      submitter: row.submitter,
      reviewedBy: row.reviewedBy,
      reviewer: row.reviewer,
      reviewComment: row.reviewComment,
      filmId: row.filmId,
      film: row.film
        ? {
            id: row.film.id,
            nameRu: row.film.nameRu,
            nameEn: row.film.nameEn,
            kinopoiskId: bigIntToJson(row.film.kinopoiskId),
          }
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      reviewedAt: row.reviewedAt,
    };
  }

  private statusToApi(status: FilmSubmissionStatus): ApiFilmSubmissionStatus {
    return status.toLowerCase() as ApiFilmSubmissionStatus;
  }

  private statusFromApi(status: ApiFilmSubmissionStatus): FilmSubmissionStatus {
    return status.toUpperCase() as FilmSubmissionStatus;
  }
}
