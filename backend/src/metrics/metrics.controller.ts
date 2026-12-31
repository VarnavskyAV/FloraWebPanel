import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import {
  MetricsOverviewQueryDto,
  RecomputeMetricsDto,
} from './dto/metrics-query.dto';
import { MetricsService } from './metrics.service';

@ApiTags('admin: metrics')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('overview')
  @ApiOperation({
    summary:
      'Дашборд: DAU/WAU/MAU, средняя длительность сессии, топ фильмов, конверсия в избранное, retention по когортам',
  })
  overview(@Query() query: MetricsOverviewQueryDto) {
    return this.metrics.overview(query.days);
  }

  @Post('recompute')
  @HttpCode(200)
  @ApiOperation({ summary: 'Пересчитать metrics_daily за последние N дней (cron делает это ежечасно)' })
  async recompute(@Body() dto: RecomputeMetricsDto) {
    const result = await this.metrics.recomputeRecent(dto.days ?? 14);
    return { ...result, overview: await this.metrics.overview(dto.days ?? 14) };
  }
}

