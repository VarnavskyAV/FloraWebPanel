import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { pageArgs, pageResult } from '../common/pagination';
import { toBigIntId } from '../common/value-parsers';
import { PrismaService } from '../prisma/prisma.service';
import {
  BlocklistQueryDto,
  CreateBlocklistDto,
  UpdateBlocklistDto,
} from './dto/blocklist.dto';

const CREATOR_SELECT = { select: { id: true, email: true, nickname: true } } as const;

@Injectable()
export class BlocklistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: BlocklistQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const term = query.q?.trim();
    const where: Prisma.ContentBlocklistWhereInput = term
      ? {
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { reason: { contains: term, mode: 'insensitive' } },
            ...(toBigIntId(term) !== null ? [{ kinopoiskId: toBigIntId(term)! }] : []),
          ],
        }
      : {};
    const [rows, total] = await Promise.all([
      this.prisma.contentBlocklist.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take,
        include: { creator: CREATOR_SELECT },
      }),
      this.prisma.contentBlocklist.count({ where }),
    ]);
    return pageResult(
      rows.map((row) => ({
        id: row.id,
        kinopoiskId: Number(row.kinopoiskId),
        title: row.title,
        reason: row.reason,
        isActive: row.isActive,
        createdBy: row.createdBy,
        creator: row.creator,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      total,
      page,
      limit,
    );
  }

  /**
   * Активная запись блоклиста:
   *  - применяется к новым импортам (film создаётся сразу isBlocked=true);
   *  - сразу блокирует уже существующую карточку (reason записи сохраняется).
   * Снятие isActive не разблокирует карточку — для этого есть /admin/films/:id/block.
   */
  async create(dto: CreateBlocklistDto, actor: AuditActor, ip?: string) {
    const kinopoiskId = BigInt(dto.kinopoiskId);
    const reason = dto.reason?.trim() || null;
    const title = dto.title?.trim() || null;
    const entry = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.contentBlocklist.upsert({
        where: { kinopoiskId },
        create: { kinopoiskId, title, reason, isActive: true, createdBy: actor.id },
        update: { title, reason, isActive: true, updatedAt: new Date() },
      });
      const film = await tx.film.findUnique({ where: { kinopoiskId }, select: { id: true, blockedReason: true } });
      if (film) {
        await tx.film.update({
          where: { id: film.id },
          data: {
            isBlocked: true,
            blockedReason: saved.reason ?? film.blockedReason ?? 'Заблокировано блоклистом',
          },
        });
      }
      return saved;
    });
    await this.audit.record({
      actor,
      action: 'blocklist.create',
      entityType: 'content_blocklist',
      entityId: entry.id,
      metadata: { kinopoiskId: dto.kinopoiskId, title, reason },
      ip,
    });
    return this.toDto(entry);
  }

  async update(id: string, dto: UpdateBlocklistDto, actor: AuditActor, ip?: string) {
    const existing = await this.prisma.contentBlocklist.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Blocklist entry not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.contentBlocklist.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title?.trim() || null } : {}),
          ...(dto.reason !== undefined ? { reason: dto.reason?.trim() || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          updatedAt: new Date(),
        },
      });
      if (dto.isActive === true) {
        const film = await tx.film.findUnique({
          where: { kinopoiskId: saved.kinopoiskId },
          select: { id: true, blockedReason: true },
        });
        if (film) {
          await tx.film.update({
            where: { id: film.id },
            data: {
              isBlocked: true,
              blockedReason: saved.reason ?? film.blockedReason ?? 'Заблокировано блоклистом',
            },
          });
        }
      }
      return saved;
    });
    await this.audit.record({
      actor,
      action: 'blocklist.update',
      entityType: 'content_blocklist',
      entityId: id,
      metadata: { kinopoiskId: Number(updated.kinopoiskId), fields: Object.keys(dto) },
      ip,
    });
    return this.toDto(updated);
  }

  async remove(id: string, actor: AuditActor, ip?: string) {
    const existing = await this.prisma.contentBlocklist.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Blocklist entry not found');
    await this.prisma.contentBlocklist.delete({ where: { id } });
    await this.audit.record({
      actor,
      action: 'blocklist.delete',
      entityType: 'content_blocklist',
      entityId: id,
      metadata: { kinopoiskId: Number(existing.kinopoiskId), title: existing.title },
      ip,
    });
    return { deleted: true };
  }

  private toDto(entry: {
    id: string;
    kinopoiskId: bigint;
    title: string | null;
    reason: string | null;
    isActive: boolean;
    createdBy: string | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: entry.id,
      kinopoiskId: Number(entry.kinopoiskId),
      title: entry.title,
      reason: entry.reason,
      isActive: entry.isActive,
      createdBy: entry.createdBy,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
  }
}

