import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { normalizeBatchBody } from '../common/batch-input';
import { validateDto } from '../common/validation';
import { EventsBatchDto } from './dto/events-batch.dto';
import { EventsService } from './events.service';

@ApiTags('events')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Post('batch')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiBody({
    type: EventsBatchDto,
    description:
      'Также принимает голый массив событий или одно событие — без обёртки { events }. ' +
      'События идемпотентны по (user_id, eventId).',
  })
  @ApiOperation({ summary: 'Батч activityEvents; идемпотентно, ответ содержит duplicates' })
  async insert(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ) {
    const dto = await validateDto(EventsBatchDto, normalizeBatchBody(body, 'events'));
    return this.events.insertBatch(user.id, dto);
  }
}
