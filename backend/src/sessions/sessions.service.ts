import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SessionsBatchDto } from './dto/sessions-batch.dto';

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Приём start/end. Одна и та же sessionId дополняется (upsert):
   * более поздний end и большая длительность не откатываются назад.
   */
  async upsertBatch(userId: string, dto: SessionsBatchDto) {
    let inserted = 0;
    let updated = 0;
    const now = new Date();
    const deviceCache = new Map<string, string | null>();

    for (const item of dto.sessions) {
      const startedAt = new Date(item.startedAt);
      const endedAt = item.endedAt ? new Date(item.endedAt) : null;
      if (Number.isNaN(startedAt.getTime()) || (endedAt && Number.isNaN(endedAt.getTime()))) {
        throw new BadRequestException(`Invalid timestamps for session ${item.sessionId}`);
      }
      if (endedAt && endedAt.getTime() < startedAt.getTime()) {
        throw new BadRequestException(`Session ${item.sessionId}: endedAt is before startedAt`);
      }
      const computedDuration =
        item.durationSeconds ??
        (endedAt ? Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000)) : 0);

      let deviceId = deviceCache.get(item.deviceId ?? '');
      if (deviceId === undefined) {
        deviceId = item.deviceId
          ? ((
              await this.prisma.device.findFirst({
                where: { id: item.deviceId, userId },
                select: { id: true },
              })
            )?.id ?? null)
          : null;
        deviceCache.set(item.deviceId ?? '', deviceId);
      }

      const existing = await this.prisma.sessionLog.findUnique({
        where: { userId_sessionId: { userId, sessionId: item.sessionId } },
      });
      if (!existing) {
        await this.prisma.sessionLog.create({
          data: {
            userId,
            sessionId: item.sessionId,
            deviceId,
            startedAt,
            endedAt,
            durationSeconds: computedDuration,
          },
        });
        inserted += 1;
      } else {
        const nextStart = startedAt < existing.startedAt ? startedAt : existing.startedAt;
        const nextEnd =
          endedAt && (!existing.endedAt || endedAt > existing.endedAt) ? endedAt : existing.endedAt;
        const nextDuration = Math.max(existing.durationSeconds, computedDuration);
        await this.prisma.sessionLog.update({
          where: { id: existing.id },
          data: {
            startedAt: nextStart,
            endedAt: nextEnd,
            durationSeconds: nextDuration,
            deviceId: deviceId ?? existing.deviceId,
          },
        });
        updated += 1;
      }
      if (deviceId) {
        await this.prisma.device.update({ where: { id: deviceId }, data: { lastSeenAt: now } });
      }
    }

    return { received: dto.sessions.length, inserted, updated };
  }
}

