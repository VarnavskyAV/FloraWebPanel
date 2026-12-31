import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateResumePointDto, UpdateResumePointDto } from './dto/resume-point.dto';
import { toResumePointDto } from './profile.mappers';

@Injectable()
export class ResumePointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.resumePoint.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    return { items: rows.map(toResumePointDto) };
  }

  async create(userId: string, dto: CreateResumePointDto) {
    const movieId = BigInt(dto.movieId);
    const seasonIndex = dto.seasonIndex ?? 0;
    const episodeIndex = dto.episodeIndex ?? 0;
    const updatedAt = dto.updatedAt ? new Date(dto.updatedAt) : new Date();
    const row = await this.prisma.resumePoint.upsert({
      where: {
        userId_movieId_seasonIndex_episodeIndex: {
          userId,
          movieId,
          seasonIndex,
          episodeIndex,
        },
      },
      create: {
        userId,
        movieId,
        title: dto.title ?? '',
        seasonIndex,
        episodeIndex,
        positionMs: dto.positionMs ?? 0,
        durationMs: dto.durationMs ?? 0,
        translation: dto.translation ?? null,
        isFinished: dto.isFinished ?? false,
        wasPlaying: dto.wasPlaying ?? true,
        updatedAt,
      },
      update: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.positionMs !== undefined ? { positionMs: dto.positionMs } : {}),
        ...(dto.durationMs !== undefined ? { durationMs: dto.durationMs } : {}),
        ...(dto.translation !== undefined ? { translation: dto.translation } : {}),
        ...(dto.isFinished !== undefined ? { isFinished: dto.isFinished } : {}),
        ...(dto.wasPlaying !== undefined ? { wasPlaying: dto.wasPlaying } : {}),
        updatedAt,
      },
    });
    const mapped = toResumePointDto(row);
    this.realtime.emitToUser(userId, 'resume.updated', { action: 'upsert', resumePoint: mapped });
    return mapped;
  }

  async update(userId: string, id: string, dto: UpdateResumePointDto) {
    const existing = await this.prisma.resumePoint.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Resume point not found');
    const row = await this.prisma.resumePoint.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.seasonIndex !== undefined ? { seasonIndex: dto.seasonIndex } : {}),
        ...(dto.episodeIndex !== undefined ? { episodeIndex: dto.episodeIndex } : {}),
        ...(dto.positionMs !== undefined ? { positionMs: dto.positionMs } : {}),
        ...(dto.durationMs !== undefined ? { durationMs: dto.durationMs } : {}),
        ...(dto.translation !== undefined ? { translation: dto.translation } : {}),
        ...(dto.isFinished !== undefined ? { isFinished: dto.isFinished } : {}),
        ...(dto.wasPlaying !== undefined ? { wasPlaying: dto.wasPlaying } : {}),
        updatedAt: dto.updatedAt ? new Date(dto.updatedAt) : new Date(),
      },
    });
    const mapped = toResumePointDto(row);
    this.realtime.emitToUser(userId, 'resume.updated', { action: 'update', resumePoint: mapped });
    return mapped;
  }

  async remove(userId: string, id: string) {
    const result = await this.prisma.resumePoint.deleteMany({ where: { id, userId } });
    if (result.count > 0) {
      this.realtime.emitToUser(userId, 'resume.updated', { action: 'delete', id });
    }
    return { deleted: result.count > 0 };
  }
}

