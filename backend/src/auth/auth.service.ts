import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, User, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ApiRole, roleToApi } from '../common/roles';
import { RequestMeta } from '../common/request-meta';
import { ApiUser, toApiUser } from '../common/user.mapper';
import { PrismaService } from '../prisma/prisma.service';
import { PASSWORD_BCRYPT_ROUNDS, generateRefreshToken, hashRefreshToken } from './auth.constants';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshExpiresAt: Date;
}

export interface AuthResponse extends AuthTokens {
  user: ApiUser;
}

export interface AccessTokenPayload {
  sub: string;
  typ: 'access';
  role: ApiRole;
  /** Версия сессий пользователя; несовпадение означает принудительный выход. */
  sv: number;
  iat?: number;
  exp?: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto, meta: RequestMeta): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    this.assertPasswordFitsBcrypt(dto.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash(dto.password, PASSWORD_BCRYPT_ROUNDS),
          nickname: dto.nickname?.trim() || email.split('@')[0],
        },
      });
      return this.buildAuthResponse(user, await this.issueTokens(user, undefined, meta));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async login(dto: LoginDto, meta: RequestMeta): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const passwordOk = user ? await bcrypt.compare(dto.password, user.passwordHash) : false;
    if (!user || !passwordOk) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is blocked');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.buildAuthResponse(updated, await this.issueTokens(updated, undefined, meta));
  }

  /**
   * Ротация refresh-токена.
   * Повторное использование уже погашенного токена трактуется как кража:
   * вся family отзывается. Атомарный claim через updateMany защищает от гонки двух refresh.
   */
  async refresh(rawToken: string, meta: RequestMeta): Promise<AuthResponse> {
    const tokenHash = hashRefreshToken(rawToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    const now = new Date();

    if (!stored || stored.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (stored.revokedAt) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    if (stored.user.status !== UserStatus.ACTIVE) {
      await this.revokeFamily(stored.familyId);
      throw new ForbiddenException('Account is blocked');
    }

    const next = generateRefreshToken();
    const access = await this.signAccessToken(stored.user);
    const expiresAt = this.refreshExpiry();
    const rotated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: now, replacedById: next.id },
      });
      if (claimed.count === 0) return false;

      await tx.refreshToken.create({
        data: {
          id: next.id,
          userId: stored.userId,
          tokenHash: next.hash,
          familyId: stored.familyId,
          expiresAt,
          ipAddress: meta.ip,
          userAgent: meta.userAgent,
        },
      });
      return true;
    });

    if (!rotated) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Refresh token reuse detected');
    }

    return {
      accessToken: access,
      refreshToken: next.raw,
      tokenType: 'Bearer',
      expiresIn: this.accessTtl(),
      refreshExpiresAt: expiresAt,
      user: toApiUser(stored.user),
    };
  }

  async logout(userId: string, rawToken?: string): Promise<{ success: true }> {
    if (rawToken) {
      const stored = await this.prisma.refreshToken.findUnique({
        where: { tokenHash: hashRefreshToken(rawToken) },
      });
      if (stored && stored.userId === userId) {
        await this.revokeFamily(stored.familyId);
      }
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { success: true };
  }

  /** Используется Socket.IO-шлюзом для аутентификации handshake. */
  async validateAccessToken(token: string): Promise<ApiUser> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>('jwt.accessSecret'),
        issuer: this.config.getOrThrow<string>('jwt.issuer'),
      });
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
    if (payload.typ !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid access token');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    // Токены, выданные до появления версии сессий, считаем нулевой версией.
    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      (payload.sv ?? 0) !== user.sessionVersion
    ) {
      throw new UnauthorizedException('Invalid access token');
    }
    return toApiUser(user);
  }

  /**
   * Выпуск пары токенов для уже аутентифицированного пользователя.
   * familyId позволяет связать несколько устройств/сессий в одну цепочку ротации.
   */
  async issueTokens(
    user: Pick<User, 'id' | 'role' | 'sessionVersion'>,
    familyId: string | undefined,
    meta: RequestMeta,
    db: Pick<Prisma.TransactionClient, 'refreshToken'> = this.prisma,
  ): Promise<AuthTokens> {
    const next = generateRefreshToken();
    const access = await this.signAccessToken(user);
    const expiresAt = this.refreshExpiry();
    await db.refreshToken.create({
      data: {
        id: next.id,
        userId: user.id,
        tokenHash: next.hash,
        familyId: familyId ?? next.id,
        expiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
    return {
      accessToken: access,
      refreshToken: next.raw,
      tokenType: 'Bearer',
      expiresIn: this.accessTtl(),
      refreshExpiresAt: expiresAt,
    };
  }

  private async buildAuthResponse(user: User, tokens: AuthTokens): Promise<AuthResponse> {
    return { ...tokens, user: toApiUser(user) };
  }

  private async signAccessToken(
    user: Pick<User, 'id' | 'role' | 'sessionVersion'>,
  ): Promise<string> {
    return this.jwt.signAsync(
      {
        sub: user.id,
        role: roleToApi(user.role),
        typ: 'access' satisfies 'access',
        sv: user.sessionVersion,
      },
      {
        secret: this.config.getOrThrow<string>('jwt.accessSecret'),
        expiresIn: this.accessTtl(),
        issuer: this.config.getOrThrow<string>('jwt.issuer'),
      },
    );
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private refreshExpiry(): Date {
    const days = this.config.get<number>('jwt.refreshTtlDays') ?? 60;
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  private accessTtl(): number {
    return this.config.get<number>('jwt.accessTtlSeconds') ?? 900;
  }

  private assertPasswordFitsBcrypt(password: string): void {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password must not exceed 72 bytes');
    }
  }
}
