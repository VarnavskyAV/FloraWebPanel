import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser } from '../common/auth-user.decorator';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('import')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: true,
      description: 'JSON flora.profile v2 как есть (profile, activityEvents, sessions, ...)',
    },
  })
  @ApiOperation({
    summary: 'Импорт flora.profile v2: раскладывает по таблицам, идемпотентно, неизвестные поля сохраняет в JSONB',
  })
  import(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.sync.importProfile(user.id, body);
  }
}

