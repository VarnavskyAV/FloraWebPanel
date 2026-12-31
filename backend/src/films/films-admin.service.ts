import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { FilmSource, Prisma } from '@prisma/client';
import { AuditActor, AuditService } from '../audit/audit.service';
import { FILM_FIELD_MAP } from '../config/film-field-map';
import { asString } from '../common/value-parsers';
import { ImageProxyService, PROXIED_IMAGE_FIELDS } from '../image-proxy/image-proxy.service';
import { PrismaService } from '../prisma/prisma.service';
import { BlockFilmDto } from './dto/block-film.dto';
import {
  CreateFilmRelationDto,
  UpdateFilmRelationDto,
} from './dto/film-relation.dto';
import { CreateFilmResourceDto, UpdateFilmResourceDto } from './dto/film-resource.dto';
import { UpdateFilmDto } from './dto/update-film.dto';
import {
  TARGET_FILM_SELECT,
  toAdminAttribute,
  toAdminRelation,
  toAdminResource,
} from './film.mappers';
import { FilmsService } from './films.service';

const ATTRIBUTE_KEY_RE = /^[A-Za-z0-9_.:-]{1,100}$/;

const RESOURCE_INCLUDE = {
  creator: { select: { id: true, email: true, nickname: true } },
} satisfies Prisma.FilmResourceInclude;

const RELATION_INCLUDE = {
  targetFilm: { select: TARGET_FILM_SELECT },
  creator: { select: { id: true, email: true, nickname: true } },
} satisfies Prisma.FilmRelationInclude;

@Injectable()
export class FilmsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly films: FilmsService,
    private readonly audit: AuditService,
    private readonly images: ImageProxyService,
  ) {}

  /**
   * PATCH нормализованных полей. Каждое изменённое поле попадает в fieldOverrides
   * и защищается от последующего resync. source='manual' — полная блокировка карточки.
   */
  async updateFilm(ref: string, dto: UpdateFilmDto, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    const input = dto as unknown as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    const nestedData: Record<string, unknown> = {};
    const changedApiFields: string[] = [];
    const changedColumns: string[] = [];

    for (const [apiKey, definition] of Object.entries(FILM_FIELD_MAP)) {
      if (!definition.editable || input[apiKey] === undefined) continue;
      let value = input[apiKey];
      // В админку постеры приходят уже через публичный прокси. В БД храним исходный URL источника,
      // иначе смена imageProxyBaseUrl в настройках «заморозит» старый домен в карточке.
      if (typeof value === 'string' && PROXIED_IMAGE_FIELDS.has(apiKey)) {
        value = (await this.images.toSourceUrl(value)) ?? value;
      }
      data[definition.column] = value;
      changedApiFields.push(apiKey);
      changedColumns.push(definition.column);
    }

    if (dto.countries !== undefined) {
      nestedData.countries = {
        deleteMany: {},
        create: this.cleanStringList(dto.countries).map((country) => ({ country })),
      };
      changedApiFields.push('countries');
      changedColumns.push('countries');
    }
    if (dto.genres !== undefined) {
      nestedData.genres = {
        deleteMany: {},
        create: this.cleanStringList(dto.genres).map((genre) => ({ genre })),
      };
      changedApiFields.push('genres');
      changedColumns.push('genres');
    }

    let sourceLocked = film.source === FilmSource.MANUAL;
    if (dto.source === 'manual') sourceLocked = true;
    if (dto.source === 'kinopoisk' || dto.source === 'mixed') sourceLocked = false;

    const overrides = Array.from(new Set([...film.fieldOverrides, ...changedColumns]));
    const nextSource = sourceLocked
      ? FilmSource.MANUAL
      : overrides.length > 0
        ? FilmSource.MIXED
        : FilmSource.KINOPOISK;

    const sourceChanged = nextSource !== film.source;
    if (changedColumns.length === 0 && !sourceChanged) {
      return this.films.getAdminFilm(film.id);
    }

    await this.prisma.film.update({
      where: { id: film.id },
      data: {
        ...(data as Prisma.FilmUpdateInput),
        ...(nestedData as Prisma.FilmUpdateInput),
        fieldOverrides: overrides,
        source: nextSource,
      },
    });

    await this.audit.record({
      actor,
      action: 'film.update',
      entityType: 'film',
      entityId: film.id,
      metadata: {
        kinopoiskId: Number(film.kinopoiskId),
        fields: changedApiFields,
        source: { from: film.source, to: nextSource },
      },
      ip,
    });
    return this.films.getAdminFilm(film.id);
  }

  async blockFilm(ref: string, dto: BlockFilmDto, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    const blocking = dto.isBlocked ?? true;
    const nextReason = blocking
      ? dto.reason !== undefined
        ? dto.reason.trim() || null
        : film.blockedReason
      : null;
    if (film.isBlocked === blocking && film.blockedReason === nextReason) {
      return this.films.getAdminFilm(film.id);
    }

    await this.prisma.film.update({
      where: { id: film.id },
      data: { isBlocked: blocking, blockedReason: nextReason },
    });
    await this.audit.record({
      actor,
      action: blocking ? 'film.block' : 'film.unblock',
      entityType: 'film',
      entityId: film.id,
      metadata: { kinopoiskId: Number(film.kinopoiskId), reason: nextReason },
      ip,
    });
    return this.films.getAdminFilm(film.id);
  }

  async setAttribute(ref: string, key: string, dto: { value?: unknown }, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    this.assertAttributeKey(key);
    if (!dto || !('value' in dto)) {
      throw new BadRequestException('Body must contain "value" (any JSON value, including null)');
    }
    const value = this.inputJson(dto.value);
    const attribute = await this.prisma.filmAttribute.upsert({
      where: { filmId_key: { filmId: film.id, key } },
      create: { filmId: film.id, key, value },
      update: { value },
    });
    await this.audit.record({
      actor,
      action: 'film.attribute.set',
      entityType: 'film',
      entityId: film.id,
      metadata: { kinopoiskId: Number(film.kinopoiskId), key },
      ip,
    });
    return toAdminAttribute(attribute);
  }

  async deleteAttribute(ref: string, key: string, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    this.assertAttributeKey(key);
    const result = await this.prisma.filmAttribute.deleteMany({
      where: { filmId: film.id, key },
    });
    if (result.count > 0) {
      await this.audit.record({
        actor,
        action: 'film.attribute.delete',
        entityType: 'film',
        entityId: film.id,
        metadata: { kinopoiskId: Number(film.kinopoiskId), key },
        ip,
      });
    }
    return { deleted: result.count > 0 };
  }

  async createResource(ref: string, dto: CreateFilmResourceDto, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    const resource = await this.prisma.filmResource.create({
      data: {
        filmId: film.id,
        provider: dto.provider.trim(),
        resourceType: dto.resourceType,
        title: dto.title?.trim() || null,
        url: dto.url.trim(),
        language: dto.language?.trim() || null,
        quality: dto.quality?.trim() || null,
        isOfficial: dto.isOfficial ?? false,
        isActive: dto.isActive ?? true,
        priority: dto.priority ?? 100,
        ...(dto.metadata !== undefined ? { metadata: this.inputJson(dto.metadata) } : {}),
        createdBy: actor.id,
      },
      include: RESOURCE_INCLUDE,
    });
    await this.audit.record({
      actor,
      action: 'film.resource.create',
      entityType: 'film',
      entityId: film.id,
      metadata: { kinopoiskId: Number(film.kinopoiskId), resourceId: resource.id, provider: resource.provider },
      ip,
    });
    return toAdminResource(resource);
  }

  async updateResource(
    ref: string,
    resourceId: string,
    dto: UpdateFilmResourceDto,
    actor: AuditActor,
    ip?: string,
  ) {
    const film = await this.requireFilm(ref);
    const existing = await this.prisma.filmResource.findFirst({
      where: { id: resourceId, filmId: film.id },
    });
    if (!existing) throw new NotFoundException('Film resource not found');

    const data: Prisma.FilmResourceUncheckedUpdateInput = {};
    if (dto.provider !== undefined) data.provider = dto.provider.trim();
    if (dto.resourceType !== undefined) data.resourceType = dto.resourceType;
    if (dto.title !== undefined) data.title = dto.title?.trim() || null;
    if (dto.url !== undefined) data.url = dto.url.trim();
    if (dto.language !== undefined) data.language = dto.language?.trim() || null;
    if (dto.quality !== undefined) data.quality = dto.quality?.trim() || null;
    if (dto.isOfficial !== undefined) data.isOfficial = dto.isOfficial;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.metadata !== undefined) data.metadata = this.inputJson(dto.metadata);

    if (Object.keys(data).length === 0) return toAdminResource(existing);

    const resource = await this.prisma.filmResource.update({
      where: { id: resourceId },
      data,
      include: RESOURCE_INCLUDE,
    });
    await this.audit.record({
      actor,
      action: 'film.resource.update',
      entityType: 'film',
      entityId: film.id,
      metadata: {
        kinopoiskId: Number(film.kinopoiskId),
        resourceId,
        fields: Object.keys(data),
      },
      ip,
    });
    return toAdminResource(resource);
  }

  async deleteResource(ref: string, resourceId: string, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    const result = await this.prisma.filmResource.deleteMany({
      where: { id: resourceId, filmId: film.id },
    });
    if (result.count > 0) {
      await this.audit.record({
        actor,
        action: 'film.resource.delete',
        entityType: 'film',
        entityId: film.id,
        metadata: { kinopoiskId: Number(film.kinopoiskId), resourceId },
        ip,
      });
    }
    return { deleted: result.count > 0 };
  }

  async createRelation(ref: string, dto: CreateFilmRelationDto, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    const targetFilmId = await this.resolveTarget(dto.targetFilmId, film.id);
    const externalUrl = dto.externalUrl?.trim() || null;
    if (!targetFilmId && !externalUrl) {
      throw new BadRequestException('Either targetFilmId or externalUrl is required');
    }

    const relation = await this.prisma.filmRelation.create({
      data: {
        filmId: film.id,
        relationType: dto.relationType,
        targetFilmId,
        externalUrl,
        title: dto.title?.trim() || null,
        description: dto.description?.trim() || null,
        priority: dto.priority ?? 100,
        ...(dto.metadata !== undefined ? { metadata: this.inputJson(dto.metadata) } : {}),
        createdBy: actor.id,
      },
      include: RELATION_INCLUDE,
    });
    await this.audit.record({
      actor,
      action: 'film.relation.create',
      entityType: 'film',
      entityId: film.id,
      metadata: {
        kinopoiskId: Number(film.kinopoiskId),
        relationId: relation.id,
        relationType: relation.relationType,
      },
      ip,
    });
    return toAdminRelation(relation);
  }

  async updateRelation(
    ref: string,
    relationId: string,
    dto: UpdateFilmRelationDto,
    actor: AuditActor,
    ip?: string,
  ) {
    const film = await this.requireFilm(ref);
    const existing = await this.prisma.filmRelation.findFirst({
      where: { id: relationId, filmId: film.id },
    });
    if (!existing) throw new NotFoundException('Film relation not found');

    const targetFilmId =
      dto.targetFilmId !== undefined
        ? await this.resolveTarget(dto.targetFilmId, film.id)
        : existing.targetFilmId;
    const externalUrl =
      dto.externalUrl !== undefined ? dto.externalUrl?.trim() || null : existing.externalUrl;
    if (!targetFilmId && !externalUrl) {
      throw new BadRequestException('Either targetFilmId or externalUrl is required');
    }

    const data: Prisma.FilmRelationUncheckedUpdateInput = {
      targetFilmId,
      externalUrl,
    };
    if (dto.relationType !== undefined) data.relationType = dto.relationType;
    if (dto.title !== undefined) data.title = dto.title?.trim() || null;
    if (dto.description !== undefined) data.description = dto.description?.trim() || null;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.metadata !== undefined) data.metadata = this.inputJson(dto.metadata);

    const relation = await this.prisma.filmRelation.update({
      where: { id: relationId },
      data,
      include: RELATION_INCLUDE,
    });
    await this.audit.record({
      actor,
      action: 'film.relation.update',
      entityType: 'film',
      entityId: film.id,
      metadata: {
        kinopoiskId: Number(film.kinopoiskId),
        relationId,
        fields: Object.keys(data),
      },
      ip,
    });
    return toAdminRelation(relation);
  }

  async deleteRelation(ref: string, relationId: string, actor: AuditActor, ip?: string) {
    const film = await this.requireFilm(ref);
    const result = await this.prisma.filmRelation.deleteMany({
      where: { id: relationId, filmId: film.id },
    });
    if (result.count > 0) {
      await this.audit.record({
        actor,
        action: 'film.relation.delete',
        entityType: 'film',
        entityId: film.id,
        metadata: { kinopoiskId: Number(film.kinopoiskId), relationId },
        ip,
      });
    }
    return { deleted: result.count > 0 };
  }

  private async resolveTarget(value: string | null | undefined, sourceFilmId: string): Promise<string | null> {
    const ref = value?.trim();
    if (!ref) return null;
    const targetId = await this.films.resolveFilmId(ref);
    if (!targetId) throw new BadRequestException('Target film not found');
    if (targetId === sourceFilmId) throw new BadRequestException('A film cannot relate to itself');
    return targetId;
  }

  private async requireFilm(ref: string) {
    const film = await this.films.findByRef(ref);
    if (!film) throw new NotFoundException('Film not found');
    return film;
  }

  private assertAttributeKey(key: string): void {
    if (!ATTRIBUTE_KEY_RE.test(key)) {
      throw new BadRequestException('Attribute key must match /^[A-Za-z0-9_.:-]{1,100}$/');
    }
  }

  private cleanStringList(values: string[]): string[] {
    return Array.from(
      new Set(
        values
          .map((value) => value.trim())
          .filter((value) => value.length > 0)
          .map((value) => value.slice(0, 160)),
      ),
    );
  }

  private inputJson(value: unknown): Prisma.InputJsonValue {
    if (value === null) return Prisma.JsonNull as unknown as Prisma.InputJsonValue;
    if (value === undefined) {
      throw new BadRequestException('JSON value must not be undefined');
    }
    return value as Prisma.InputJsonValue;
  }
}
