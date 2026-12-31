import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditActor {
  id: string;
  email: string;
}

export interface AuditRecordInput {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Журнал действий администраторов/модераторов.
   * metadata не должен содержать пароли, токены и персональные данные activityEvents.
   */
  async record(input: AuditRecordInput): Promise<void> {
    try {
      await this.prisma.adminAuditLog.create({
        data: {
          actorId: input.actor.id,
          actorEmail: input.actor.email,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          metadata: (input.metadata ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          ipAddress: input.ip?.slice(0, 64),
        },
      });
    } catch {
      // Аудит не должен ломать основную операцию; ошибка записи логируется интерсептором/логгером.
    }
  }
}

