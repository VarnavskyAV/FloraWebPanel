import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/auth-user.decorator';
import { toBigIntId } from '../common/value-parsers';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { UpdateKinopoiskSettingsDto } from './dto/kinopoisk-settings.dto';
import {
  EnqueueKinopoiskDto,
  FetchKinopoiskFilmQueryDto,
  KinopoiskQueueQueryDto,
} from './dto/kinopoisk-queue.dto';
import { KinopoiskService } from './kinopoisk.service';
import { KinopoiskSettingsService } from './kinopoisk-settings.service';

type HttpRequestMeta = { ip?: string };

@ApiTags('admin: kinopoisk')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/kinopoisk')
export class KinopoiskController {
  constructor(
    private readonly settings: KinopoiskSettingsService,
    private readonly kinopoisk: KinopoiskService,
    private readonly audit: AuditService,
  ) {}

  @Get('settings')
  @ApiOperation({
    summary: 'Настройки Kinopoisk: авто-загрузка очереди и прокси изображений (ключ API не возвращается)',
  })
  getSettings() {
    return this.settings.getEffective();
  }

  @Patch('settings')
  @ApiOperation({
    summary:
      'Изменить авто-режим/интервал/батч/задержку, включить прокси и задать публичный origin для постеров',
  })
  async updateSettings(
    @Body() dto: UpdateKinopoiskSettingsDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    const result = await this.settings.update(dto);
    await this.audit.record({
      actor,
      action: 'kinopoisk.settings.update',
      entityType: 'kinopoisk_settings',
      entityId: '1',
      metadata: { fields: Object.keys(dto), imageProxyBaseUrl: result.imageProxyBaseUrl },
      ip: req.ip,
    });
    return result;
  }

  @Post('films/:kinopoiskId/fetch')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Ручной режим: запросить фильм у kinopoiskapiunofficial.tech по kinopoiskId. dryRun=true — preview diff',
  })
  fetchFilm(
    @Param('kinopoiskId', ParseIntPipe) kinopoiskId: number,
    @Query() query: FetchKinopoiskFilmQueryDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    const id = toBigIntId(kinopoiskId);
    if (id === null || id <= 0n) throw new BadRequestException('kinopoiskId must be a positive integer');
    return this.kinopoisk.fetchManual(id, {
      dryRun: query?.dryRun === true,
      actor,
      ip: req.ip,
    });
  }

  @Get('queue')
  @ApiOperation({ summary: 'Очередь загрузки Kinopoisk счётчики по статусам и пагинация' })
  queue(@Query() query: KinopoiskQueueQueryDto) {
    return this.kinopoisk.listQueue(query);
  }

  @Post('queue')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Добавить kinopoiskId в очередь (список и/или диапазон from..to). refetch=true перезапрашивает уже обработанные',
  })
  enqueue(
    @Body() dto: EnqueueKinopoiskDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.kinopoisk.enqueue(dto, actor, req.ip);
  }

  @Post('queue/:id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Вернуть задачу очереди в PENDING и сбросить счётчик попыток' })
  retry(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.kinopoisk.retry(id, actor, req.ip);
  }

  @Delete('queue/:id')
  @ApiOperation({ summary: 'Удалить задачу очереди (нельзя во время PROCESSING)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.kinopoisk.remove(id, actor, req.ip);
  }
}
