import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { toBigIntId } from '../common/value-parsers';
import { CreateFavoriteDto, UpdateFavoriteDto } from './dto/favorite.dto';
import { toFavoriteDto } from './profile.mappers';

@Injectable()
export class FavoritesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.favorite.findMany({
      where: { userId },
      orderBy: { addedAt: 'desc' },
    });
    return { items: rows.map(toFavoriteDto) };
  }

  async create(userId: string, dto: CreateFavoriteDto) {
    const filmId = BigInt(dto.filmId);
    const addedAt = dto.addedAt ? new Date(dto.addedAt) : new Date();
    const existing = await this.prisma.favorite.findUnique({
      where: { userId_filmId: { userId, filmId } },
    });
    const row = existing
      ? await this.prisma.favorite.update({
          where: { id: existing.id },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.posterUrl !== undefined ? { posterUrl: dto.posterUrl } : {}),
            ...(dto.type !== undefined ? { type: dto.type } : {}),
            ...(dto.addedAt !== undefined ? { addedAt } : {}),
            ...(dto.isFavorite !== undefined ? { isFavorite: dto.isFavorite } : {}),
            updatedAt: new Date(),
          },
        })
      : await this.prisma.favorite.create({
          data: {
            userId,
            filmId,
            title: dto.title ?? '',
            posterUrl: dto.posterUrl ?? null,
            type: dto.type ?? null,
            addedAt,
            isFavorite: dto.isFavorite ?? true,
          },
        });
    const mapped = toFavoriteDto(row);
    this.realtime.emitToUser(userId, 'favorite.updated', {
      action: existing ? 'update' : 'add',
      favorite: mapped,
    });
    return mapped;
  }

  async update(userId: string, filmIdRaw: string, dto: UpdateFavoriteDto) {
    const filmId = this.parseFilmId(filmIdRaw);
    const existing = await this.prisma.favorite.findUnique({
      where: { userId_filmId: { userId, filmId } },
    });
    if (!existing) throw new NotFoundException('Favorite not found');
    const row = await this.prisma.favorite.update({
      where: { id: existing.id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.posterUrl !== undefined ? { posterUrl: dto.posterUrl } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        ...(dto.addedAt !== undefined ? { addedAt: new Date(dto.addedAt) } : {}),
        ...(dto.isFavorite !== undefined ? { isFavorite: dto.isFavorite } : {}),
        updatedAt: new Date(),
      },
    });
    const mapped = toFavoriteDto(row);
    this.realtime.emitToUser(userId, 'favorite.updated', { action: 'update', favorite: mapped });
    return mapped;
  }

  async remove(userId: string, filmIdRaw: string) {
    const filmId = this.parseFilmId(filmIdRaw);
    const result = await this.prisma.favorite.deleteMany({ where: { userId, filmId } });
    if (result.count > 0) {
      this.realtime.emitToUser(userId, 'favorite.updated', {
        action: 'remove',
        filmId: Number(filmId),
      });
    }
    return { deleted: result.count > 0 };
  }

  private parseFilmId(raw: string): bigint {
    const filmId = toBigIntId(raw);
    if (filmId === null) throw new BadRequestException('filmId must be a positive integer');
    return filmId;
  }
}

