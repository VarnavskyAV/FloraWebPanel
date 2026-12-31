import { Injectable, NotFoundException } from '@nestjs/common';
import { DeviceType, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { pageArgs, pageResult } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { AdminDevicesQueryDto } from './dto/admin-devices.query.dto';
import { ApiDeviceType, RegisterDeviceDto, UpdateDeviceDto } from './dto/device.dto';

export const deviceTypeToApi = (type: DeviceType): ApiDeviceType => {
  switch (type) {
    case DeviceType.TV:
      return 'tv';
    case DeviceType.PHONE:
      return 'phone';
    default:
      return 'web';
  }
};

export const deviceTypeFromApi = (type: ApiDeviceType): DeviceType => {
  switch (type) {
    case 'tv':
      return DeviceType.TV;
    case 'phone':
      return DeviceType.PHONE;
    default:
      return DeviceType.WEB;
  }
};

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listForUser(userId: string) {
    const devices = await this.prisma.device.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
    });
    return { items: devices.map((device) => this.toDevice(device)) };
  }

  /**
   * Идемпотентная регистрация: при наличии fingerprint обновляет существующее
   * устройство пользователя (heartbeat) вместо создания дубля.
   */
  async register(userId: string, dto: RegisterDeviceDto) {
    const fingerprint = dto.fingerprint?.trim() || null;
    if (fingerprint) {
      const existing = await this.prisma.device.findFirst({ where: { userId, fingerprint } });
      if (existing) {
        const updated = await this.prisma.device.update({
          where: { id: existing.id },
          data: { name: dto.name, type: deviceTypeFromApi(dto.type), lastSeenAt: new Date() },
        });
        return this.toDevice(updated);
      }
    }
    const created = await this.prisma.device.create({
      data: {
        userId,
        name: dto.name,
        type: deviceTypeFromApi(dto.type),
        fingerprint,
      },
    });
    return this.toDevice(created);
  }

  async update(userId: string, id: string, dto: UpdateDeviceDto) {
    const device = await this.prisma.device.findFirst({ where: { id, userId } });
    if (!device) throw new NotFoundException('Device not found');
    const updated = await this.prisma.device.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.type !== undefined ? { type: deviceTypeFromApi(dto.type) } : {}),
        lastSeenAt: new Date(),
      },
    });
    return this.toDevice(updated);
  }

  async remove(userId: string, id: string) {
    const device = await this.prisma.device.findFirst({ where: { id, userId } });
    if (!device) throw new NotFoundException('Device not found');
    await this.prisma.device.delete({ where: { id } });
    return { deleted: true };
  }

  async adminList(query: AdminDevicesQueryDto) {
    const { skip, take, page, limit } = pageArgs(query);
    const where: Prisma.DeviceWhereInput = {
      ...(query.type ? { type: deviceTypeFromApi(query.type) } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { fingerprint: { contains: query.q, mode: 'insensitive' } },
              { user: { is: { email: { contains: query.q, mode: 'insensitive' } } } },
              { user: { is: { nickname: { contains: query.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [devices, total] = await Promise.all([
      this.prisma.device.findMany({
        where,
        orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take,
        include: { user: { select: { id: true, email: true, nickname: true } } },
      }),
      this.prisma.device.count({ where }),
    ]);
    return pageResult(
      devices.map((device) => ({
        ...this.toDevice(device),
        user: device.user,
      })),
      total,
      page,
      limit,
    );
  }

  async adminRemove(id: string, actor: { id: string; email: string }, ip?: string) {
    const device = await this.prisma.device.findUnique({
      where: { id },
      include: { user: { select: { email: true } } },
    });
    if (!device) throw new NotFoundException('Device not found');
    await this.prisma.device.delete({ where: { id } });
    await this.audit.record({
      actor,
      action: 'device.delete',
      entityType: 'device',
      entityId: id,
      metadata: { name: device.name, ownerEmail: device.user?.email ?? null },
      ip,
    });
    return { deleted: true };
  }

  private toDevice(device: {
    id: string;
    userId: string | null;
    name: string;
    type: DeviceType;
    fingerprint: string | null;
    lastSeenAt: Date;
    createdAt: Date;
  }) {
    return {
      id: device.id,
      userId: device.userId,
      name: device.name,
      type: deviceTypeToApi(device.type),
      fingerprint: device.fingerprint,
      lastSeenAt: device.lastSeenAt,
      createdAt: device.createdAt,
    };
  }
}

