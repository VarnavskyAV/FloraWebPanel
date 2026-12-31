import { User, UserRole, UserStatus } from '@prisma/client';
import { ApiRole, roleToApi } from './roles';

export type ApiUserStatus = 'active' | 'blocked';

export interface ApiUser {
  id: string;
  email: string;
  nickname: string;
  avatarUri: string | null;
  role: ApiRole;
  status: ApiUserStatus;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export const statusToApi = (status: UserStatus): ApiUserStatus =>
  status === UserStatus.BLOCKED ? 'blocked' : 'active';

export const toApiUser = (user: User): ApiUser => ({
  id: user.id,
  email: user.email,
  nickname: user.nickname,
  avatarUri: user.avatarUri,
  role: roleToApi(user.role),
  status: statusToApi(user.status),
  createdAt: user.createdAt,
  lastLoginAt: user.lastLoginAt,
});

export const isAdminRole = (role: UserRole): boolean => role === UserRole.ADMIN;

