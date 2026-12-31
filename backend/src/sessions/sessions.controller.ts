import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { normalizeBatchBody } from '../common/batch-input';
import { validateDto } from '../common/validation';
import { SessionsBatchDto } from './dto/sessions-batch.dto';
import { SessionsService } from './sessions.service';

@ApiTags('sessions')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiBody({
    type: SessionsBatchDto,
    description: 'Также принимает голый массив сессий или одну сессию без обёртки { sessions }.',
  })
  @ApiOperation({ summary: 'Батч сессий: старт/завершение, durationSeconds; upsert по sessionId' })
  async upsert(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    const dto = await validateDto(SessionsBatchDto, normalizeBatchBody(body, 'sessions'));
    return this.sessions.upsertBatch(user.id, dto);
  }
}
