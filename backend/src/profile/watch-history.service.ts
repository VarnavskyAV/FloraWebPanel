import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toBigIntId } from '../common/value-parsers';
import { CreateWatchHistoryDto, UpdateWatchHistoryDto } from './dto/watch-history.dto';
import { toWatchHistoryDto } from './profile.mappers';

@Injectable()
export class WatchHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const rows = await this.prisma.watchHistory.findMany({
      where: { userId },
      orderBy: { lastWatchedAt: 'desc' },
    });
    return { items: rows.map(toWatchHistoryDto) };
  }

  async create(userId: string, dto: CreateWatchHistoryDto) {
    const filmId = BigInt(dto.filmId);
    const lastWatchedAt = dto.lastWatchedAt ? new Date(dto.lastWatchedAt) : new Date();
    const existing = await this.prisma.watchHistory.findUnique({
      where: { userId_filmId: { userId, filmId } },
    });
    const row = existing
      ? await this.prisma.watchHistory.update({
          where: { id: existing.id },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.posterUrl !== undefined ? { posterUrl: dto.posterUrl } : {}),
            ...(dto.progressSeconds !== undefined ? { progressSeconds: dto.progressSeconds } : {}),
            ...(dto.totalDurationSeconds !== undefined
              ? { totalDurationSeconds: dto.totalDurationSeconds }
              : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
            ...(dto.type !== undefined ? { type: dto.type } : {}),
            lastWatchedAt,
            updatedAt: new Date(),
          },
        })
      : await this.prisma.watchHistory.create({
          data: {
            userId,
            filmId,
            title: dto.title ?? '',
            posterUrl: dto.posterUrl ?? null,
            progressSeconds: dto.progressSeconds ?? 0,
            totalDurationSeconds: dto.totalDurationSeconds ?? 0,
            status: dto.status ?? 'watching',
            type: dto.type ?? null,
            lastWatchedAt,
          },
        });
    return toWatchHistoryDto(row);
  }

  async update(userId: string, filmIdRaw: string, dto: UpdateWatchHistoryDto) {
    const filmId = this.parseFilmId(filmIdRaw);
    const existing = await this.prisma.watchHistory.findUnique({
      where: { userId_filmId: { userId, filmId } },
    });
    if (!existing) throw new NotFoundException('Watch history item not found');
    const row = await this.prisma.watchHistory.update({
      where: { id: existing.id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.posterUrl !== undefined ? { posterUrl: dto.posterUrl } : {}),
        ...(dto.progressSeconds !== undefined ? { progressSeconds: dto.progressSeconds } : {}),
        ...(dto.totalDurationSeconds !== undefined
          ? { totalDurationSeconds: dto.totalDurationSeconds }
          : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.type !== undefined ? { type: dto.type } : {}),
        lastWatchedAt: dto.lastWatchedAt ? new Date(dto.lastWatchedAt) : new Date(),
        updatedAt: new Date(),
      },
    });
    return toWatchHistoryDto(row);
  }

  async remove(userId: string, filmIdRaw: string) {
    const filmId = this.parseFilmId(filmIdRaw);
    const result = await this.prisma.watchHistory.deleteMany({ where: { userId, filmId } });
    return { deleted: result.count > 0 };
  }

  private parseFilmId(raw: string): bigint {
    const filmId = toBigIntId(raw);
    if (filmId === null) throw new BadRequestException('filmId must be a positive integer');
    return filmId;
  }
}

