import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole, UserStatus } from '@prisma/client';
import { toBigIntId } from '../common/value-parsers';
import { roleToApi, roleFromApi, ApiRole } from '../common/roles';
import { statusToApi } from '../common/user.mapper';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { ListUsersQueryDto } from './dto/list-users.query.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  nickname: true,
  avatarUri: true,
  role: true,
  status: true,
  blockReason: true,
  profileId: true,
  createdAt: true,
  lastLoginAt: true,
  updatedAt: true,
  devices: {
    orderBy: { lastSeenAt: 'desc' as const },
    select: {
      id: true,
      name: true,
      type: true,
      fingerprint: true,
      lastSeenAt: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      activityEvents: true,
      sessions: true,
      favorites: true,
      watchHistory: true,
      resumePoints: true,
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(query: ListUsersQueryDto) {
    const { skip, take, page, limit } = this.page(query);
    const where: Prisma.UserWhereInput = {
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { nickname: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.role ? { role: roleFromApi(query.role) } : {}),
      ...(query.status ? { status: query.status === 'blocked' ? UserStatus.BLOCKED : UserStatus.ACTIVE } : {}),
    };
    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: ADMIN_USER_SELECT,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: users.map((user) => this.toAdminUser(user)),
      total,
      page,
      limit,
      pages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: ADMIN_USER_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');
    return this.toAdminUser(user);
  }

  async updateRole(
    id: string,
    dto: UpdateUserRoleDto,
    actor: { id: string; email: string },
    ip?: string,
  ) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, email: true, status: true, nickname: true, avatarUri: true, blockReason: true, profileId: true, createdAt: true, lastLoginAt: true, updatedAt: true },
    });
    if (!target) throw new NotFoundException('User not found');

    const nextRole = roleFromApi(dto.role);
    if (target.role === UserRole.ADMIN && nextRole !== UserRole.ADMIN) {
      const otherAdmins = await this.prisma.user.count({
        where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE, id: { not: id } },
      });
      if (otherAdmins === 0) {
        throw new BadRequestException('Cannot demote the last active administrator');
      }
    }
    if (target.role === nextRole) {
      return this.findOne(id);
    }

    await this.prisma.user.update({ where: { id }, data: { role: nextRole } });
    await this.audit.record({
      actor,
      action: 'user.role.update',
      entityType: 'user',
      entityId: id,
      metadata: { from: roleToApi(target.role), to: dto.role, email: target.email },
      ip,
    });
    return this.findOne(id);
  }

  async updateStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actor: { id: string; email: string },
    ip?: string,
  ) {
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, email: true, status: true, nickname: true, avatarUri: true, blockReason: true, profileId: true, createdAt: true, lastLoginAt: true, updatedAt: true, devices: true },
    });
    if (!target) throw new NotFoundException('User not found');

    const blocking = dto.status === 'blocked';
    if (blocking && actor.id === id) {
      throw new BadRequestException('You cannot block your own account');
    }
    if (blocking && target.role === UserRole.ADMIN) {
      const otherAdmins = await this.prisma.user.count({
        where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE, id: { not: id } },
      });
      if (otherAdmins === 0) {
        throw new BadRequestException('Cannot block the last active administrator');
      }
    }
    const nextStatus = blocking ? UserStatus.BLOCKED : UserStatus.ACTIVE;
    if (target.status === nextStatus) {
      return this.findOne(id);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          status: nextStatus,
          blockReason: blocking ? dto.reason?.trim() || 'Заблокировано администратором' : null,
        },
      });
      if (blocking) {
        // Блокировка должна немедленно лишать возможности обновлять access-токены.
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });

    if (blocking) this.realtime.disconnectUser(id);
    await this.audit.record({
      actor,
      action: blocking ? 'user.block' : 'user.unblock',
      entityType: 'user',
      entityId: id,
      metadata: { email: target.email, reason: blocking ? dto.reason ?? null : null },
      ip,
    });
    return this.findOne(id);
  }

  private toAdminUser(user: {
    id: string;
    email: string;
    nickname: string;
    avatarUri: string | null;
    role: UserRole;
    status: UserStatus;
    blockReason: string | null;
    profileId: string | null;
    createdAt: Date;
    lastLoginAt: Date | null;
    updatedAt: Date;
    devices: Array<{ id: string; name: string; type: string; fingerprint: string | null; lastSeenAt: Date; createdAt: Date }>;
    _count: {
      activityEvents: number;
      sessions: number;
      favorites: number;
      watchHistory: number;
      resumePoints: number;
    };
  }) {
    return {
      id: user.id,
      email: user.email,
      nickname: user.nickname,
      avatarUri: user.avatarUri,
      role: roleToApi(user.role),
      status: statusToApi(user.status),
      blockReason: user.blockReason,
      profileId: user.profileId,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      updatedAt: user.updatedAt,
      devices: user.devices,
      counts: user._count,
    };
  }

  private page(query: { page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    return { page, limit, skip: (page - 1) * limit, take: limit };
  }
}

