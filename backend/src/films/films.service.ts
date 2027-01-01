import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { looksLikeKinopoiskQuery, parseKinopoiskIdQuery } from '../common/kinopoisk-url';
import { pageArgs, pageResult } from '../common/pagination';
import { isUuid, toBigIntId } from '../common/value-parsers';
import { PrismaService } from '../prisma/prisma.service';
import {
  TARGET_FILM_SELECT,
  FilmCore,
  toAdminAttribute,
  toAdminFilmBase,
  toAdminRelation,
  toAdminResource,
  toPublicFilm,
  toPublicRelation,
  toPublicResource,
} from './film.mappers';
import { AdminListFilmsQueryDto, FilmSort, ListFilmsQueryDto } from './dto/list-films.query.dto';
import { sourceFromApi } from './film.mappers';

const ADMIN_RESOURCE_INCLUDE = {
  creator: { select: { id: true, email: true, nickname: true } },
} satisfies Prisma.FilmResourceInclude;

const ADMIN_RELATION_INCLUDE = {
  targetFilm: { select: TARGET_FILM_SELECT },
  creator: { select: { id: true, email: true, nickname: true } },
} satisfies Prisma.FilmRelationInclude;

@Injectable()
export class FilmsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * films/:id принимает и внутренний UUID, и kinopoiskId — клиенты ТВ/телефона
   * работают с kinopoisk filmId, админка — с UUID.
   */
  async resolveFilmId(ref: string): Promise<string | null> {
    const where = this.refWhere(ref);
    if (!where) return null;
    const film = await this.prisma.film.findFirst({ where, select: { id: true } });
    return film?.id ?? null;
  }

  async findByRef(ref: string): Promise<FilmCore | null> {
    const where = this.refWhere(ref);
    if (!where) return null;
    return this.prisma.film.findFirst({ where, include: { countries: true, genres: true } });
  }

  async listPublic(query: ListFilmsQueryDto) {
    return this.list(query, false);
  }

  async listAdmin(query: AdminListFilmsQueryDto) {
    return this.list(query, true);
  }

  async findPublic(ref: string) {
    const where = this.refWhere(ref);
    if (!where) throw new NotFoundException('Film not found');

    const film = await this.prisma.film.findFirst({
      where: { ...where, isBlocked: false },
      include: {
        countries: true,
        genres: true,
        resources: {
          where: { isActive: true },
          orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        },
        relations: {
          orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
          include: { targetFilm: { select: TARGET_FILM_SELECT } },
        },
      },
    });
    if (!film) throw new NotFoundException('Film not found');

    return {
      ...toPublicFilm(film),
      resources: film.resources.map(toPublicResource),
      relations: film.relations
        .filter((relation) => relation.targetFilm?.isBlocked !== true)
        .map(toPublicRelation),
    };
  }

  async raw(ref: string) {
    const where = this.refWhere(ref);
    if (!where) throw new NotFoundException('Film not found');
    const film = await this.prisma.film.findFirst({
      where: { ...where, isBlocked: false },
      select: {
        id: true,
        kinopoiskId: true,
        rawJson: true,
        sourceVersion: true,
        lastSyncAt: true,
      },
    });
    if (!film) throw new NotFoundException('Film not found');
    return {
      id: film.id,
      kinopoiskId: Number(film.kinopoiskId),
      sourceVersion: film.sourceVersion,
      lastSyncAt: film.lastSyncAt,
      raw: film.rawJson,
    };
  }

  async resources(ref: string) {
    const id = await this.requirePublicFilmId(ref);
    const items = await this.prisma.filmResource.findMany({
      where: { filmId: id, isActive: true },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });
    return { items: items.map(toPublicResource) };
  }

  async relations(ref: string) {
    const id = await this.requirePublicFilmId(ref);
    const rows = await this.prisma.filmRelation.findMany({
      where: { filmId: id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      include: { targetFilm: { select: TARGET_FILM_SELECT } },
    });
    return {
      items: rows
        .filter((relation) => relation.targetFilm?.isBlocked !== true)
        .map(toPublicRelation),
    };
  }

  async getAdminFilm(ref: string) {
    const where = this.refWhere(ref);
    if (!where) throw new NotFoundException('Film not found');
    const film = await this.prisma.film.findFirst({
      where,
      include: {
        countries: true,
        genres: true,
        resources: {
          orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
          include: ADMIN_RESOURCE_INCLUDE,
        },
        relations: {
          orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
          include: ADMIN_RELATION_INCLUDE,
        },
        attributes: { orderBy: { key: 'asc' } },
      },
    });
    if (!film) throw new NotFoundException('Film not found');

    return {
      ...toAdminFilmBase(film),
      resources: film.resources.map(toAdminResource),
      relations: film.relations.map(toAdminRelation),
      attributes: film.attributes.map(toAdminAttribute),
    };
  }

  private async list(query: AdminListFilmsQueryDto, admin: boolean) {
    const { skip, take, page, limit } = pageArgs(query);
    const conditions: Prisma.FilmWhereInput[] = [];
    const term = query.q?.trim();

    if (term) {
      if (admin) {
        const kinopoiskId = parseKinopoiskIdQuery(term);
        const numeric = /^\d+$/.test(term);
        if (kinopoiskId !== null) {
          const idOr: Prisma.FilmWhereInput[] = [{ kinopoiskId }];
          if (numeric) {
            // Число может быть названием фильма («1917», «300»). Добавляем только точное
            // совпадение по названию, без «содержит», чтобы не находить лишние фильмы.
            idOr.push(...this.exactTitleWhere(term));
          }
          conditions.push(idOr.length === 1 ? idOr[0] : { OR: idOr });
        } else if (looksLikeKinopoiskQuery(term)) {
          // ID вне допустимого диапазона или ссылка Кинопоиска без ID фильма/сериала.
          conditions.push({ kinopoiskId: -1n });
        } else if (query.exact === true) {
          conditions.push({
            OR: [
              ...this.exactTitleWhere(term),
              { imdbId: { equals: term, mode: 'insensitive' } },
            ],
          });
        } else {
          conditions.push({
            OR: [
              { nameRu: { contains: term, mode: 'insensitive' } },
              { nameEn: { contains: term, mode: 'insensitive' } },
              { nameOriginal: { contains: term, mode: 'insensitive' } },
              { imdbId: { contains: term, mode: 'insensitive' } },
            ],
          });
        }
      } else {
        // Публичный поиск оставляем прежним: подстрока по названиям/IMDb и kinopoiskId для чисел.
        const qOr: Prisma.FilmWhereInput[] = [
          { nameRu: { contains: term, mode: 'insensitive' } },
          { nameEn: { contains: term, mode: 'insensitive' } },
          { nameOriginal: { contains: term, mode: 'insensitive' } },
          { imdbId: { contains: term, mode: 'insensitive' } },
        ];
        const numeric = /^\d+$/.test(term) ? toBigIntId(term) : null;
        if (numeric !== null) qOr.push({ kinopoiskId: numeric });
        conditions.push({ OR: qOr });
      }
    }
    if (query.year !== undefined) conditions.push({ year: query.year });
    if (query.type) conditions.push({ type: { equals: query.type, mode: 'insensitive' } });
    if (query.genre) {
      conditions.push({
        genres: { some: { genre: { equals: query.genre, mode: 'insensitive' } } },
      });
    }
    if (query.country) {
      conditions.push({
        countries: { some: { country: { equals: query.country, mode: 'insensitive' } } },
      });
    }
    if (!admin) {
      conditions.push({ isBlocked: false });
    } else {
      if (query.blocked !== undefined) conditions.push({ isBlocked: query.blocked });
      if (query.source) conditions.push({ source: sourceFromApi(query.source) });
    }

    const where: Prisma.FilmWhereInput = conditions.length ? { AND: conditions } : {};
    const sort: FilmSort = query.sort ?? 'createdAt';
    const direction = query.order ?? 'desc';
    // Prisma 6 не принимает объект { sort, nulls } в orderBy для обычных полей (только SortOrder).
    // Поэтому сортируем обычным направлением; для ASC NULL и так идут последними.
    const orderBy = [{ [sort]: direction }, { id: 'asc' }] as Prisma.FilmOrderByWithRelationInput[];

    const [films, total] = await Promise.all([
      this.prisma.film.findMany({
        where,
        orderBy,
        skip,
        take,
        include: { countries: true, genres: true },
      }),
      this.prisma.film.count({ where }),
    ]);

    return pageResult(
      films.map((film) => (admin ? toAdminFilmBase(film) : toPublicFilm(film))),
      total,
      page,
      limit,
    );
  }

  private async requirePublicFilmId(ref: string): Promise<string> {
    const where = this.refWhere(ref);
    if (!where) throw new NotFoundException('Film not found');
    const film = await this.prisma.film.findFirst({
      where: { ...where, isBlocked: false },
      select: { id: true },
    });
    if (!film) throw new NotFoundException('Film not found');
    return film.id;
  }

  private exactTitleWhere(term: string): Prisma.FilmWhereInput[] {
    return [
      { nameRu: { equals: term, mode: 'insensitive' } },
      { nameEn: { equals: term, mode: 'insensitive' } },
      { nameOriginal: { equals: term, mode: 'insensitive' } },
    ];
  }

  private refWhere(ref: string): Prisma.FilmWhereInput | null {
    const trimmed = ref.trim();
    if (isUuid(trimmed)) return { id: trimmed };
    const kinopoiskId = toBigIntId(trimmed);
    if (kinopoiskId !== null) return { kinopoiskId };
    return null;
  }
}
