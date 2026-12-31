import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toBigIntId } from '../common/value-parsers';
import { PrismaService } from '../prisma/prisma.service';
import { EventsBatchDto } from './dto/events-batch.dto';

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Идемпотентный батч: уникальность (user_id, event_id) + INSERT ... ON CONFLICT DO NOTHING
   * (Prisma createMany skipDuplicates). Повторная отправка батча не задваивает события.
   */
  async insertBatch(userId: string, dto: EventsBatchDto) {
    const deviceId = await this.resolveOwnedDevice(userId, dto.deviceId);
    const receivedAt = new Date();

    const rows = dto.events.map((event) => {
      const occurredAt = event.timestamp ? new Date(event.timestamp) : receivedAt;
      if (Number.isNaN(occurredAt.getTime())) {
        throw new BadRequestException(`Invalid timestamp for event ${event.eventId}`);
      }
      const metadata = event.metadata;
      return {
        eventId: event.eventId,
        userId,
        deviceId,
        type: event.type,
        filmId: metadata ? toBigIntId(metadata.filmId) : null,
        metadata: (metadata ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        occurredAt,
      };
    });

    const inserted = await this.prisma.activityEvent.createMany({
      data: rows,
      skipDuplicates: true,
    });
    if (deviceId) {
      await this.prisma.device.update({ where: { id: deviceId }, data: { lastSeenAt: receivedAt } });
    }
    return {
      received: rows.length,
      inserted: inserted.count,
      duplicates: rows.length - inserted.count,
    };
  }

  private async resolveOwnedDevice(userId: string, deviceId?: string): Promise<string | null> {
    if (!deviceId) return null;
    const device = await this.prisma.device.findFirst({
      where: { id: deviceId, userId },
      select: { id: true },
    });
    return device?.id ?? null;
  }
}

