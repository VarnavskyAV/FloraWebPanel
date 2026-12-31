import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LinkCodeStatus, Prisma, UserStatus } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { RequestMeta } from '../common/request-meta';
import { pageArgs, pageResult } from '../common/pagination';
import { toApiUser } from '../common/user.mapper';
import { deviceTypeToApi } from '../devices/devices.service';
import { PrismaService } from '../prisma/prisma.service';
import { AdminLinkCodesQueryDto, LinkRequestDto } from './dto/link.dto';
import { generateLinkCode, normalizeLinkCode } from './link-code.util';

@Injectable()
export class LinkService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  onModuleInit(): void {
    // При старте помечаем просроченные коды; ленивое обновление в status() тоже есть.
    void this.expireStaleCodes().catch(() => undefined);
  }

  /**
   * ТВ запрашивает код. Повторный запрос с тем же fingerprint переиспользует
   * непривязанное устройство и отменяет его предыдущий pending-код.
   */
  async request(dto: LinkRequestDto) {
    const ttlSeconds = this.config.get<number>('link.codeTtlSeconds') ?? 300;
    const fingerprint = dto.fingerprint?.trim() || null;
    const deviceName = dto.deviceName?.trim() || 'Android TV';
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateLinkCode();
      try {
        return await this.prisma.$transaction(async (tx) => {
          let device = fingerprint
            ? await tx.device.findFirst({
                where: { userId: null, fingerprint, type: 'TV' },
                orderBy: { createdAt: 'desc' },
              })
            : null;
          if (!device) {
            device = await tx.device.create({
              data: { name: deviceName, type: 'TV', fingerprint, userId: null },
            });
          } else if (device.name !== deviceName) {
            device = await tx.device.update({ where: { id: device.id }, data: { name: deviceName } });
          }

          await tx.deviceLinkCode.updateMany({
            where: { deviceId: device.id, status: LinkCodeStatus.PENDING },
            data: { status: LinkCodeStatus.CANCELLED },
          });
          await tx.deviceLinkCode.create({
            data: { code, deviceId: device.id, expiresAt },
          });
          return {
            code,
            expiresAt,
            expiresInSeconds: ttlSeconds,
            status: 'pending' as const,
          };
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          continue; // коллизия кода — генерируем новый
        }
        throw error;
      }
    }
    throw new Error('Failed to generate a unique link code');
  }

  /** Телефон (залогиненный пользователь) подтверждает код. */
  async confirm(codeRaw: string, userId: string) {
    const code = normalizeLinkCode(codeRaw);
    const now = new Date();
    const row = await this.prisma.deviceLinkCode.findUnique({
      where: { code },
      include: { device: true },
    });
    if (!row) throw new BadRequestException('Code is invalid or expired');

    if (row.expiresAt.getTime() <= now.getTime()) {
      if (row.status === LinkCodeStatus.PENDING) {
        await this.prisma.deviceLinkCode.update({
          where: { id: row.id },
          data: { status: LinkCodeStatus.EXPIRED },
        });
      }
      throw new BadRequestException('Code is invalid or expired');
    }
    if (row.status !== LinkCodeStatus.PENDING) {
      throw new BadRequestException('Code has already been used or cancelled');
    }

    const claimed = await this.prisma.deviceLinkCode.updateMany({
      where: { id: row.id, status: LinkCodeStatus.PENDING },
      data: { status: LinkCodeStatus.CONFIRMED, userId, confirmedAt: now },
    });
    if (claimed.count === 0) {
      throw new BadRequestException('Code has already been used or cancelled');
    }
    return {
      status: 'confirmed' as const,
      deviceName: row.device.name,
      expiresAt: row.expiresAt,
    };
  }

  /**
   * ТВ опрашивает статус. При CONFIRMED код атомарно «погашается» и ТВ получает JWT.
   * Повторный опрос после этого вернёт consumed (без токенов) — это защита от replay.
   */
  async status(codeRaw: string, meta: RequestMeta) {
    const code = normalizeLinkCode(codeRaw);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const row = await tx.deviceLinkCode.findUnique({
        where: { code },
        include: { device: true, user: true },
      });
      if (!row) return { kind: 'missing' as const };

      if (row.status === LinkCodeStatus.PENDING) {
        if (row.expiresAt.getTime() <= now.getTime()) {
          await tx.deviceLinkCode.update({
            where: { id: row.id },
            data: { status: LinkCodeStatus.EXPIRED },
          });
          return { kind: 'expired' as const, expiresAt: row.expiresAt };
        }
        return { kind: 'pending' as const, expiresAt: row.expiresAt };
      }
      if (row.status === LinkCodeStatus.CONFIRMED) {
        if (row.expiresAt.getTime() <= now.getTime()) {
          await tx.deviceLinkCode.update({
            where: { id: row.id },
            data: { status: LinkCodeStatus.EXPIRED },
          });
          return { kind: 'expired' as const, expiresAt: row.expiresAt };
        }
        if (!row.user || !row.userId || row.user.status !== UserStatus.ACTIVE) {
          return { kind: 'blocked' as const };
        }
        const claimed = await tx.deviceLinkCode.updateMany({
          where: { id: row.id, status: LinkCodeStatus.CONFIRMED },
          data: { status: LinkCodeStatus.CONSUMED, consumedAt: now },
        });
        if (claimed.count === 0) return { kind: 'consumed' as const };

        const tokens = await this.auth.issueTokens(row.user, undefined, meta, tx);
        const device = await tx.device.update({
          where: { id: row.deviceId },
          data: { userId: row.userId, lastSeenAt: now },
        });
        return {
          kind: 'confirmed' as const,
          tokens,
          user: toApiUser(row.user),
          device,
        };
      }
      if (row.status === LinkCodeStatus.EXPIRED) {
        return { kind: 'expired' as const, expiresAt: row.expiresAt };
      }
      if (row.status === LinkCodeStatus.CANCELLED) return { kind: 'cancelled' as const };
      return { kind: 'consumed' as const };
    });

    switch (result.kind) {
      case 'missing':
        throw new NotFoundException('Link code not found');
      case 'pending':
        return { status: 'pending' as const, expiresAt: result.expiresAt };
      case 'expired':
        return { status: 'expired' as const, expiresAt: result.expiresAt };
      case 'cancelled':
        return { status: 'cancelled' as const };
      case 'consumed':
        return { status: 'consumed' as const };
      case 'blocked':
        throw new ForbiddenException('Account is blocked');
      case 'confirmed':
        return {
          status: 'confirmed' as const,
          ...result.tokens,
          user: result.user,
          device: {
            id: result.device.id,
            name: result.device.name,
            type: deviceTypeToApi(result.device.type),
            lastSeenAt: result.device.lastSeenAt,
          },
        };
    }
  }

  async adminList(query: AdminLinkCodesQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const status = query.status ? this.fromApiStatus(query.status) : undefined;
    const where: Prisma.DeviceLinkCodeWhereInput = {
      ...(status ? { status } : {}),
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q.trim().toUpperCase() } },
              { device: { name: { contains: query.q, mode: 'insensitive' } } },
              { user: { is: { email: { contains: query.q, mode: 'insensitive' } } } },
              { user: { is: { nickname: { contains: query.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.deviceLinkCode.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          device: { select: { id: true, name: true, type: true, lastSeenAt: true } },
          user: { select: { id: true, email: true, nickname: true } },
        },
      }),
      this.prisma.deviceLinkCode.count({ where }),
    ]);
    return pageResult(
      rows.map((row) => ({
        id: row.id,
        code: row.code,
        status: this.toApiStatus(row.status),
        deviceId: row.deviceId,
        device: { ...row.device, type: deviceTypeToApi(row.device.type) },
        userId: row.userId,
        user: row.user,
        expiresAt: row.expiresAt,
        confirmedAt: row.confirmedAt,
        consumedAt: row.consumedAt,
        createdAt: row.createdAt,
      })),
      total,
      page,
      limit,
    );
  }

  async adminCancel(id: string) {
    const row = await this.prisma.deviceLinkCode.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Link code not found');
    if (row.status === LinkCodeStatus.PENDING || row.status === LinkCodeStatus.CONFIRMED) {
      await this.prisma.deviceLinkCode.update({
        where: { id },
        data: { status: LinkCodeStatus.CANCELLED },
      });
      return { cancelled: true };
    }
    return { cancelled: false };
  }

  private async expireStaleCodes(): Promise<void> {
    await this.prisma.deviceLinkCode.updateMany({
      where: { status: { in: [LinkCodeStatus.PENDING, LinkCodeStatus.CONFIRMED] }, expiresAt: { lte: new Date() } },
      data: { status: LinkCodeStatus.EXPIRED },
    });
  }

  private toApiStatus(status: LinkCodeStatus): string {
    return status.toLowerCase();
  }

  private fromApiStatus(status: string): LinkCodeStatus {
    return status.toUpperCase() as LinkCodeStatus;
  }
}
