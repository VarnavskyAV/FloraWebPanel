import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { UserStatus } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from '../common/auth-user.decorator';
import { roleToApi } from '../common/roles';
import { PrismaService } from '../prisma/prisma.service';
import { AccessTokenPayload } from './auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('jwt.accessSecret'),
      issuer: config.getOrThrow<string>('jwt.issuer'),
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthUser> {
    if (!payload || payload.typ !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid access token');
    }
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      (payload.sv ?? 0) !== user.sessionVersion
    ) {
      throw new UnauthorizedException('Account is blocked or deleted');
    }
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      nickname: user.nickname,
      avatarUri: user.avatarUri,
    };
  }
}
