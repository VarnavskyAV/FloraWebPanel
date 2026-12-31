import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { pageArgs, pageResult } from '../common/pagination';
import { isUuid } from '../common/value-parsers';
import { toFilmSummary } from '../films/film.mappers';
import { FilmsService } from '../films/films.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddCollectionItemDto,
  AdminCollectionsQueryDto,
  CreateCollectionDto,
  UpdateCollectionDto,
} from './dto/collection.dto';

const PUBLIC_ITEMS_INCLUDE = {
  items: {
    orderBy: { position: 'asc' },
    include: { film: { include: { countries: true, genres: true } } },
  },
} satisfies Prisma.CollectionInclude;

const ADMIN_ITEMS_INCLUDE = {
  items: {
    orderBy: { position: 'asc' },
    include: { film: { include: { countries: true, genres: true } } },
  },
  creator: { select: { id: true, email: true, nickname: true } },
} satisfies Prisma.CollectionInclude;

@Injectable()
export class CollectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly films: FilmsService,
    private readonly audit: AuditService,
  ) {}

  // ── Публичные ──────────────────────────────────────────────────────────

  async listPublic() {
    const collections = await this.prisma.collection.findMany({
      where: { isPublic: true },
      orderBy: { createdAt: 'desc' },
      include: PUBLIC_ITEMS_INCLUDE,
    });
    return { items: collections.map((collection) => this.toPublicCollection(collection)) };
  }

  async findPublic(id: string) {
    const collection = await this.prisma.collection.findFirst({
      where: { id, isPublic: true },
      include: PUBLIC_ITEMS_INCLUDE,
    });
    if (!collection) throw new NotFoundException('Collection not found');
    return this.toPublicCollection(collection);
  }

  // ── Админские ──────────────────────────────────────────────────────────

  async adminList(query: AdminCollectionsQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const where: Prisma.CollectionWhereInput = query.q
      ? { title: { contains: query.q.trim(), mode: 'insensitive' } }
      : {};
    const [collections, total] = await Promise.all([
      this.prisma.collection.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take,
        include: {
          creator: { select: { id: true, email: true, nickname: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.collection.count({ where }),
    ]);
    return pageResult(
      collections.map((collection) => ({
        id: collection.id,
        title: collection.title,
        description: collection.description,
        isPublic: collection.isPublic,
        createdBy: collection.createdBy,
        creator: collection.creator,
        itemCount: collection._count.items,
        createdAt: collection.createdAt,
        updatedAt: collection.updatedAt,
      })),
      total,
      page,
      limit,
    );
  }

  async adminGet(id: string) {
    return this.toAdminCollection(await this.requireCollection(id));
  }

  async create(dto: CreateCollectionDto, actor: AuditActor, ip?: string) {
    const collection = await this.prisma.collection.create({
      data: {
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        isPublic: dto.isPublic ?? false,
        createdBy: actor.id,
      },
      include: ADMIN_ITEMS_INCLUDE,
    });
    await this.audit.record({
      actor,
      action: 'collection.create',
      entityType: 'collection',
      entityId: collection.id,
      metadata: { title: collection.title, isPublic: collection.isPublic },
      ip,
    });
    return this.toAdminCollection(collection);
  }

  async update(id: string, dto: UpdateCollectionDto, actor: AuditActor, ip?: string) {
    await this.ensureCollectionExists(id);
    await this.prisma.collection.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.isPublic !== undefined ? { isPublic: dto.isPublic } : {}),
      },
    });
    await this.audit.record({
      actor,
      action: 'collection.update',
      entityType: 'collection',
      entityId: id,
      metadata: { fields: Object.keys(dto), isPublic: dto.isPublic },
      ip,
    });
    return this.adminGet(id);
  }

  async remove(id: string, actor: AuditActor, ip?: string) {
    const collection = await this.ensureCollectionExists(id);
    await this.prisma.collection.delete({ where: { id } });
    await this.audit.record({
      actor,
      action: 'collection.delete',
      entityType: 'collection',
      entityId: id,
      metadata: { title: collection.title },
      ip,
    });
    return { deleted: true };
  }

  async addItem(id: string, dto: AddCollectionItemDto, actor: AuditActor, ip?: string) {
    await this.ensureCollectionExists(id);
    const filmId = await this.films.resolveFilmId(dto.filmId);
    if (!filmId) throw new NotFoundException('Film not found');

    const existing = await this.prisma.collectionItem.findUnique({
      where: { collectionId_filmId: { collectionId: id, filmId } },
    });
    if (existing) throw new ConflictException('Film is already in this collection');

    const last = await this.prisma.collectionItem.aggregate({
      where: { collectionId: id },
      _max: { position: true },
    });
    await this.prisma.collectionItem.create({
      data: { collectionId: id, filmId, position: (last._max.position ?? -1) + 1 },
    });
    await this.prisma.collection.update({ where: { id }, data: { updatedAt: new Date() } });
    await this.audit.record({
      actor,
      action: 'collection.item.add',
      entityType: 'collection',
      entityId: id,
      metadata: { filmId, kinopoiskId: dto.filmId },
      ip,
    });
    return this.adminGet(id);
  }

  async removeItem(id: string, itemId: string, actor: AuditActor, ip?: string) {
    await this.ensureCollectionExists(id);
    const item = await this.prisma.collectionItem.findFirst({
      where: { id: itemId, collectionId: id },
      include: { film: { select: { kinopoiskId: true } } },
    });
    if (!item) throw new NotFoundException('Collection item not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.collectionItem.delete({ where: { id: itemId } });
      // Закрываем «дыру» в позициях, чтобы порядок оставался плотным 0..N-1.
      const remaining = await tx.collectionItem.findMany({
        where: { collectionId: id },
        orderBy: { position: 'asc' },
        select: { id: true },
      });
      for (let index = 0; index < remaining.length; index += 1) {
        await tx.collectionItem.update({ where: { id: remaining[index].id }, data: { position: index } });
      }
      await tx.collection.update({ where: { id }, data: { updatedAt: new Date() } });
    });
    await this.audit.record({
      actor,
      action: 'collection.item.remove',
      entityType: 'collection',
      entityId: id,
      metadata: { itemId, filmId: item.filmId, kinopoiskId: Number(item.film.kinopoiskId) },
      ip,
    });
    return this.adminGet(id);
  }

  /**
   * Drag-n-drop порядок. filmIds должен содержать ровно все текущие фильмы
   * коллекции (без пропусков и дублей) — защита от случайной потери элементов.
   */
  async reorder(id: string, filmIds: string[], actor: AuditActor, ip?: string) {
    await this.ensureCollectionExists(id);
    const items = await this.prisma.collectionItem.findMany({
      where: { collectionId: id },
      select: { id: true, filmId: true },
    });
    const current = new Set(items.map((item) => item.filmId));
    const incoming = new Set(filmIds);
    if (
      filmIds.length !== items.length ||
      incoming.size !== filmIds.length ||
      incoming.size !== current.size ||
      !filmIds.every((filmId) => current.has(filmId))
    ) {
      throw new BadRequestException('filmIds must contain every current film exactly once');
    }

    await this.prisma.$transaction(async (tx) => {
      for (let position = 0; position < filmIds.length; position += 1) {
        await tx.collectionItem.update({
          where: { collectionId_filmId: { collectionId: id, filmId: filmIds[position] } },
          data: { position },
        });
      }
      await tx.collection.update({ where: { id }, data: { updatedAt: new Date() } });
    });
    await this.audit.record({
      actor,
      action: 'collection.reorder',
      entityType: 'collection',
      entityId: id,
      metadata: { order: filmIds },
      ip,
    });
    return this.adminGet(id);
  }

  private async requireCollection(id: string) {
    if (!isUuid(id)) throw new NotFoundException('Collection not found');
    const collection = await this.prisma.collection.findUnique({
      where: { id },
      include: ADMIN_ITEMS_INCLUDE,
    });
    if (!collection) throw new NotFoundException('Collection not found');
    return collection;
  }

  private async ensureCollectionExists(id: string) {
    if (!isUuid(id)) throw new NotFoundException('Collection not found');
    const collection = await this.prisma.collection.findUnique({
      where: { id },
      select: { id: true, title: true },
    });
    if (!collection) throw new NotFoundException('Collection not found');
    return collection;
  }

  private toPublicCollection(collection: {
    id: string;
    title: string;
    description: string | null;
    isPublic: boolean;
    createdAt: Date;
    updatedAt: Date;
    items: Array<{
      position: number;
      film: Prisma.FilmGetPayload<{ include: { countries: true; genres: true } }>;
    }>;
  }) {
    return {
      id: collection.id,
      title: collection.title,
      description: collection.description,
      isPublic: collection.isPublic,
      items: collection.items
        .filter((item) => !item.film.isBlocked)
        .map((item) => ({
          position: item.position,
          film: toFilmSummary(item.film),
        })),
      createdAt: collection.createdAt,
      updatedAt: collection.updatedAt,
    };
  }

  private toAdminCollection(collection: {
    id: string;
    title: string;
    description: string | null;
    isPublic: boolean;
    createdBy: string | null;
    createdAt: Date;
    updatedAt: Date;
    creator: { id: string; email: string; nickname: string } | null;
    items: Array<{
      id: string;
      position: number;
      addedAt: Date;
      filmId: string;
      film: Prisma.FilmGetPayload<{ include: { countries: true; genres: true } }>;
    }>;
  }) {
    return {
      id: collection.id,
      title: collection.title,
      description: collection.description,
      isPublic: collection.isPublic,
      createdBy: collection.createdBy,
      creator: collection.creator,
      createdAt: collection.createdAt,
      updatedAt: collection.updatedAt,
      items: collection.items.map((item) => ({
        id: item.id,
        position: item.position,
        addedAt: item.addedAt,
        film: { ...toFilmSummary(item.film), isBlocked: item.film.isBlocked },
      })),
    };
  }
}
