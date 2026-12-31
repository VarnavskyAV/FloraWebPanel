import { UserRole } from '@prisma/client';

export type ApiRole = 'user' | 'moderator' | 'admin';

export const API_ROLES: ApiRole[] = ['user', 'moderator', 'admin'];

export function roleToApi(role: UserRole): ApiRole {
  switch (role) {
    case UserRole.ADMIN:
      return 'admin';
    case UserRole.MODERATOR:
      return 'moderator';
    default:
      return 'user';
  }
}

export function roleFromApi(role: ApiRole): UserRole {
  switch (role) {
    case 'admin':
      return UserRole.ADMIN;
    case 'moderator':
      return UserRole.MODERATOR;
    default:
      return UserRole.USER;
  }
}

