import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { getRequestMeta } from '../common/request-meta';
import { toApiUser } from '../common/user.mapper';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { LogoutDto, RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Регистрация пользователя (роль всегда user)' })
  register(@Body() dto: RegisterDto, @Req() req: Parameters<typeof getRequestMeta>[0]) {
    return this.auth.register(dto, getRequestMeta(req));
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Вход по email и паролю; возвращает JWT access + refresh' })
  login(@Body() dto: LoginDto, @Req() req: Parameters<typeof getRequestMeta>[0]) {
    return this.auth.login(dto, getRequestMeta(req));
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ротация refresh-токена; повторное использование отзывает всю family' })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Parameters<typeof getRequestMeta>[0]) {
    return this.auth.refresh(dto.refreshToken, getRequestMeta(req));
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Отзыв refresh-токена или всех активных токенов пользователя' })
  logout(@CurrentUser() user: AuthUser, @Body() dto: LogoutDto) {
    return this.auth.logout(user.id, dto.refreshToken);
  }

  @Get('me')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Текущий пользователь' })
  async me(@CurrentUser() user: AuthUser) {
    const record = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { user: toApiUser(record) };
  }
}

