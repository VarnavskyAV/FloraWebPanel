import {
  Controller,
  Delete,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { bigIntToJson } from '../common/value-parsers';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export class DeleteProfileQueryDto {
  @ApiPropertyOptional({ enum: ['DELETE'], description: 'Защита от случайного удаления' })
  @IsIn(['DELETE'])
  confirm: 'DELETE';
}

@ApiTags('profile')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('profile')
export class ProfileController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get('export')
  @ApiOperation({
    summary: 'Экспорт профиля flora.profile v2: профиль, события, сессии, избранное, история, resume, настройки',
  })
  async export(@CurrentUser() actor: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    const [events, sessions, favorites, history, resume, settings, appearance] = await Promise.all([
      this.prisma.activityEvent.findMany({
        where: { userId: actor.id },
        orderBy: { occurredAt: 'asc' },
      }),
      this.prisma.sessionLog.findMany({
        where: { userId: actor.id },
        orderBy: { startedAt: 'asc' },
      }),
      this.prisma.favorite.findMany({
        where: { userId: actor.id },
        orderBy: { addedAt: 'asc' },
      }),
      this.prisma.watchHistory.findMany({
        where: { userId: actor.id },
        orderBy: { lastWatchedAt: 'asc' },
      }),
      this.prisma.resumePoint.findMany({
        where: { userId: actor.id },
        orderBy: { updatedAt: 'asc' },
      }),
      this.prisma.userSettings.findUnique({ where: { userId: actor.id } }),
      this.prisma.userAppearance.findUnique({ where: { userId: actor.id } }),
    ]);

    return {
      schema: 'flora.profile',
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: {
        id: user.profileId ?? user.id,
        nickname: user.nickname,
        avatarUri: user.avatarUri,
        createdAt: user.profileCreatedAt ?? user.createdAt,
        lastLoginAt: user.profileLastLoginAt ?? user.lastLoginAt,
      },
      activityEvents: events.map((event) => ({
        eventId: event.eventId,
        type: event.type,
        timestamp: event.occurredAt,
        metadata: event.metadata ?? {},
        userId: event.userId,
      })),
      sessions: sessions.map((session) => ({
        sessionId: session.sessionId,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        durationSeconds: session.durationSeconds,
      })),
      favorites: favorites.map((favorite) => ({
        filmId: bigIntToJson(favorite.filmId),
        title: favorite.title,
        posterUrl: favorite.posterUrl,
        type: favorite.type,
        addedAt: favorite.addedAt,
        isFavorite: favorite.isFavorite,
      })),
      watchHistory: history.map((item) => ({
        filmId: bigIntToJson(item.filmId),
        title: item.title,
        posterUrl: item.posterUrl,
        progressSeconds: item.progressSeconds,
        totalDurationSeconds: item.totalDurationSeconds,
        status: item.status,
        lastWatchedAt: item.lastWatchedAt,
        type: item.type,
      })),
      resumePoints: resume.map((point) => ({
        movieId: bigIntToJson(point.movieId),
        title: point.title,
        seasonIndex: point.seasonIndex,
        episodeIndex: point.episodeIndex,
        positionMs: point.positionMs,
        durationMs: point.durationMs,
        translation: point.translation,
        isFinished: point.isFinished,
        wasPlaying: point.wasPlaying,
        updatedAt: point.updatedAt,
      })),
      searchHistory: user.searchHistory ?? [],
      settings: {
        language: settings?.language ?? 'ru',
        theme: settings?.theme ?? 'system',
      },
      appearance: {
        themeMode: appearance?.themeMode ?? 'system',
        colors: appearance?.colors ?? {},
      },
      onboarding: user.onboarding ?? null,
      updatePreferences: user.updatePreferences ?? null,
    };
  }

  @Delete()
  @ApiOperation({
    summary: 'Необратимо удалить аккаунт и все персональные данные. Требует ?confirm=DELETE',
  })
  async remove(@CurrentUser() actor: AuthUser, @Query() query: DeleteProfileQueryDto) {
    if (query?.confirm !== 'DELETE') {
      throw new BadRequestException('Pass ?confirm=DELETE to delete the account');
    }
    this.realtime.disconnectUser(actor.id);
    await this.prisma.user.delete({ where: { id: actor.id } });
    return { deleted: true };
  }
}
