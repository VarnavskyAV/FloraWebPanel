import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole, UserStatus } from '@prisma/client';
import { roleToApi, roleFromApi, ApiRole } from '../common/roles';
import { statusToApi } from '../common/user.mapper';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  ACTIVITY_COUNTER_KEYS,
  ActivityCounts,
  ActivityOffsets,
  EMPTY_ACTIVITY_COUNTS,
} from './dto/activity-counts.dto';
import { ListUsersQueryDto } from './dto/list-users.query.dto';
import { ResetUserDto } from './dto/reset-user.dto';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';

type AuditValue = string | number | null;

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  nickname: true,
  avatarUri: true,
  role: true,
  status: true,
  blockReason: true,
  profileId: true,
  profileCreatedAt: true,
  profileLastLoginAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  adminActivityOffsets: true,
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

  /**
   * Редактирование учётной записи, дат активности и отображаемых счётчиков.
   * Счётчики хранятся как admin-only поправка к фактическому количеству записей,
   * поэтому ручная правка не создаёт фиктивные события и не искажает аналитику.
   */
  async update(
    id: string,
    dto: UpdateAdminUserDto,
    actor: { id: string; email: string },
    ip?: string,
  ) {
    let result: { updated: boolean; email: string; changes: Record<string, { from: AuditValue; to: AuditValue }> };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const target = await tx.user.findUnique({
          where: { id },
          select: ADMIN_USER_SELECT,
        });
        if (!target) throw new NotFoundException('User not found');

        const data: Prisma.UserUpdateInput = {};
        const changes: Record<string, { from: AuditValue; to: AuditValue }> = {};
        const baseCounts = this.baseCounts(target._count);
        const currentOffsets = this.readActivityOffsets(target.adminActivityOffsets);
        const currentCounts = this.applyOffsets(baseCounts, currentOffsets);

        if (dto.nickname !== undefined) {
          const next = dto.nickname.trim();
          if (!next) throw new BadRequestException('Nickname must not be empty');
          if (next !== target.nickname) {
            data.nickname = next;
            changes.nickname = { from: target.nickname, to: next };
          }
        }

        if (dto.email !== undefined) {
          const next = dto.email.trim().toLowerCase();
          if (next !== target.email) {
            const owner = await tx.user.findFirst({
              where: { email: next, id: { not: id } },
              select: { id: true },
            });
            if (owner) throw new ConflictException('Email is already taken');
            data.email = next;
            changes.email = { from: target.email, to: next };
          }
        }

        if (dto.avatarUri !== undefined) {
          const next = this.optionalText(dto.avatarUri);
          if (next !== target.avatarUri) {
            data.avatarUri = next;
            changes.avatarUri = { from: target.avatarUri, to: next };
          }
        }

        if (dto.profileId !== undefined) {
          const next = this.optionalText(dto.profileId);
          if (next !== target.profileId) {
            data.profileId = next;
            changes.profileId = { from: target.profileId, to: next };
          }
        }

        if (dto.lastLoginAt !== undefined) {
          const next = dto.lastLoginAt === null ? null : new Date(dto.lastLoginAt);
          if (!this.sameDate(target.lastLoginAt, next)) {
            data.lastLoginAt = next;
            changes.lastLoginAt = {
              from: target.lastLoginAt?.toISOString() ?? null,
              to: next?.toISOString() ?? null,
            };
          }
        }

        if (dto.profileLastLoginAt !== undefined) {
          const next = dto.profileLastLoginAt === null ? null : new Date(dto.profileLastLoginAt);
          if (!this.sameDate(target.profileLastLoginAt, next)) {
            data.profileLastLoginAt = next;
            changes.profileLastLoginAt = {
              from: target.profileLastLoginAt?.toISOString() ?? null,
              to: next?.toISOString() ?? null,
            };
          }
        }

        if (dto.profileCreatedAt !== undefined) {
          const next = dto.profileCreatedAt === null ? null : new Date(dto.profileCreatedAt);
          if (!this.sameDate(target.profileCreatedAt, next)) {
            data.profileCreatedAt = next;
            changes.profileCreatedAt = {
              from: target.profileCreatedAt?.toISOString() ?? null,
              to: next?.toISOString() ?? null,
            };
          }
        }

        if (dto.counts) {
          const offsets: ActivityOffsets = { ...currentOffsets };
          let offsetsChanged = false;
          for (const key of ACTIVITY_COUNTER_KEYS) {
            const desired = dto.counts[key];
            if (desired === undefined) continue;
            if (desired !== currentCounts[key]) {
              changes[`counts.${key}`] = { from: currentCounts[key], to: desired };
            }
            // Поправка = желаемое значение − фактическое количество записей.
            // Новые реальные события продолжат увеличивать отображаемый счётчик.
            const nextOffset = desired - baseCounts[key];
            if (nextOffset !== (offsets[key] ?? 0)) {
              if (nextOffset === 0) delete offsets[key];
              else offsets[key] = nextOffset;
              offsetsChanged = true;
            }
          }
          if (offsetsChanged) {
            data.adminActivityOffsets =
              Object.keys(offsets).length === 0
                ? Prisma.DbNull
                : (offsets as Prisma.InputJsonValue);
          }
        }

        if (Object.keys(data).length === 0) {
          return { updated: false, email: target.email, changes };
        }

        await tx.user.update({ where: { id }, data });
        return { updated: true, email: target.email, changes };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already taken');
      }
      throw error;
    }

    if (!result.updated) {
      return this.findOne(id);
    }

    await this.audit.record({
      actor,
      action: 'user.update',
      entityType: 'user',
      entityId: id,
      metadata: { email: result.email, changes: result.changes },
      ip,
    });
    return this.findOne(id);
  }

  /**
   * Сбрасывает пользовательские данные в ноль, но не удаляет сам аккаунт.
   * Сохраняются email, пароль, никнейм, аватар, роль и статус.
   */
  async reset(
    id: string,
    dto: ResetUserDto,
    actor: { id: string; email: string },
    ip?: string,
  ) {
    if (dto.confirm !== 'RESET') {
      throw new BadRequestException('Pass confirm=RESET to clear user data');
    }
    if (actor.id === id) {
      throw new BadRequestException('You cannot clear the data of your own account');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          devices: { select: { id: true } },
        },
      });
      if (!target) throw new NotFoundException('User not found');

      const deviceIds = target.devices.map((device) => device.id);
      const linkCodeWhere: Prisma.DeviceLinkCodeWhereInput =
        deviceIds.length > 0
          ? { OR: [{ userId: id }, { deviceId: { in: deviceIds } }] }
          : { userId: id };

      const cleared = {
        linkCodes: (await tx.deviceLinkCode.deleteMany({ where: linkCodeWhere })).count,
        activityEvents: (await tx.activityEvent.deleteMany({ where: { userId: id } })).count,
        sessions: (await tx.sessionLog.deleteMany({ where: { userId: id } })).count,
        favorites: (await tx.favorite.deleteMany({ where: { userId: id } })).count,
        watchHistory: (await tx.watchHistory.deleteMany({ where: { userId: id } })).count,
        resumePoints: (await tx.resumePoint.deleteMany({ where: { userId: id } })).count,
        refreshTokens: (await tx.refreshToken.deleteMany({ where: { userId: id } })).count,
        settings: (await tx.userSettings.deleteMany({ where: { userId: id } })).count,
        appearance: (await tx.userAppearance.deleteMany({ where: { userId: id } })).count,
        devices: (await tx.device.deleteMany({ where: { userId: id } })).count,
      };

      await tx.user.update({
        where: { id },
        data: {
          searchHistory: Prisma.DbNull,
          onboarding: Prisma.DbNull,
          updatePreferences: Prisma.DbNull,
          floraProfileRaw: Prisma.DbNull,
          adminActivityOffsets: Prisma.DbNull,
          profileId: null,
          profileCreatedAt: null,
          profileLastLoginAt: null,
          lastLoginAt: null,
          // Отзывает уже выданные access-токены, refresh-токены удалены выше.
          sessionVersion: { increment: 1 },
        },
      });

      return { email: target.email, cleared };
    });

    this.realtime.disconnectUser(id);
    await this.audit.record({
      actor,
      action: 'user.data.reset',
      entityType: 'user',
      entityId: id,
      metadata: { email: result.email, cleared: result.cleared },
      ip,
    });
    return { user: await this.findOne(id), cleared: result.cleared };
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
    profileCreatedAt: Date | null;
    profileLastLoginAt: Date | null;
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    adminActivityOffsets: Prisma.JsonValue | null;
    devices: Array<{ id: string; name: string; type: string; fingerprint: string | null; lastSeenAt: Date; createdAt: Date }>;
    _count: {
      activityEvents: number;
      sessions: number;
      favorites: number;
      watchHistory: number;
      resumePoints: number;
    };
  }) {
    const baseCounts = this.baseCounts(user._count);
    const offsets = this.readActivityOffsets(user.adminActivityOffsets);
    return {
      id: user.id,
      email: user.email,
      nickname: user.nickname,
      avatarUri: user.avatarUri,
      role: roleToApi(user.role),
      status: statusToApi(user.status),
      blockReason: user.blockReason,
      profileId: user.profileId,
      profileCreatedAt: user.profileCreatedAt,
      profileLastLoginAt: user.profileLastLoginAt,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      updatedAt: user.updatedAt,
      devices: user.devices,
      counts: this.applyOffsets(baseCounts, offsets),
      baseCounts,
      activityAdjusted: ACTIVITY_COUNTER_KEYS.some((key) => (offsets[key] ?? 0) !== 0),
    };
  }

  private baseCounts(counts: {
    activityEvents: number;
    sessions: number;
    favorites: number;
    watchHistory: number;
    resumePoints: number;
  }): ActivityCounts {
    return {
      activityEvents: counts.activityEvents,
      sessions: counts.sessions,
      favorites: counts.favorites,
      watchHistory: counts.watchHistory,
      resumePoints: counts.resumePoints,
    };
  }

  private applyOffsets(base: ActivityCounts, offsets: ActivityOffsets): ActivityCounts {
    const result: ActivityCounts = { ...EMPTY_ACTIVITY_COUNTS };
    for (const key of ACTIVITY_COUNTER_KEYS) {
      result[key] = Math.max(0, base[key] + (offsets[key] ?? 0));
    }
    return result;
  }

  private readActivityOffsets(value: Prisma.JsonValue | null): ActivityOffsets {
    const source =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const offsets: ActivityOffsets = {};
    for (const key of ACTIVITY_COUNTER_KEYS) {
      const raw = source[key];
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const offset = Math.trunc(raw);
        if (offset !== 0) offsets[key] = offset;
      }
    }
    return offsets;
  }

  private optionalText(value: string | null): string | null {
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private sameDate(left: Date | null, right: Date | null): boolean {
    return (left?.getTime() ?? null) === (right?.getTime() ?? null);
  }

  private page(query: { page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    return { page, limit, skip: (page - 1) * limit, take: limit };
  }
}
