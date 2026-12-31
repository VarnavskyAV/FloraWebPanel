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
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { toBigIntId } from '../common/value-parsers';
import { AllohaQueueWorker } from './alloha-queue.worker';
import { AllohaService } from './alloha.service';
import { AllohaSettingsService } from './alloha-settings.service';
import { UpdateAllohaSettingsDto } from './dto/alloha-settings.dto';
import {
  AllohaQueueQueryDto,
  EnqueueAllohaPagesDto,
  FetchAllohaFilmQueryDto,
} from './dto/alloha-queue.dto';

type HttpRequestMeta = { ip?: string };

@ApiTags('admin: alloha')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/alloha')
export class AllohaController {
  constructor(
    private readonly settings: AllohaSettingsService,
    private readonly alloha: AllohaService,
    private readonly worker: AllohaQueueWorker,
    private readonly audit: AuditService,
  ) {}

  @Get('settings')
  @ApiOperation({
    summary: 'Настройки Alloha: сохранённый токен, авто-режим и курсор обхода списка',
  })
  getSettings() {
    return this.settings.getEffective();
  }

  @Patch('settings')
  @ApiOperation({
    summary:
      'Изменить токен Alloha (пустая строка очищает), авто-режим, интервал, число страниц за запуск и курсор',
  })
  async updateSettings(
    @Body() dto: UpdateAllohaSettingsDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    const result = await this.settings.update(dto);
    // В аудит попадают только имена изменённых полей — без значений токена.
    await this.audit.record({
      actor,
      action: 'alloha.settings.update',
      entityType: 'alloha_settings',
      entityId: '1',
      metadata: { fields: Object.keys(dto) },
      ip: req.ip,
    });
    this.worker.wake();
    return result;
  }

  @Post('films/:kinopoiskId/fetch')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Ручной режим: запросить фильм у api.alloha.tv по kinopoiskId, привести к JSON Кинопоиска. dryRun=true — preview diff',
  })
  fetchFilm(
    @Param('kinopoiskId', ParseIntPipe) kinopoiskId: number,
    @Query() query: FetchAllohaFilmQueryDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    const id = toBigIntId(kinopoiskId);
    if (id === null || id <= 0n) throw new BadRequestException('kinopoiskId must be a positive integer');
    return this.alloha.fetchManual(id, {
      dryRun: query?.dryRun === true,
      actor,
      ip: req.ip,
    });
  }

  @Get('queue')
  @ApiOperation({
    summary: 'Очередь постраничной загрузки Alloha: задачи, фильтры и счётчики по статусам',
  })
  queue(@Query() query: AllohaQueueQueryDto) {
    return this.alloha.listQueue(query);
  }

  @Post('queue')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Добавить страницы списка Alloha в очередь (pages и/или диапазон from..to). refetch=true перезапрашивает обработанные',
  })
  enqueue(
    @Body() dto: EnqueueAllohaPagesDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.alloha.enqueuePages(dto, actor, req.ip);
  }

  @Post('queue/:id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Вернуть задачу страницы в PENDING и сбросить счётчик попыток' })
  retry(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.alloha.retry(id, actor, req.ip);
  }

  @Delete('queue/:id')
  @ApiOperation({ summary: 'Удалить задачу страницы из очереди (нельзя во время PROCESSING)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.alloha.remove(id, actor, req.ip);
  }
}
