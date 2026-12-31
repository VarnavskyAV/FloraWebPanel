import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { CreateWatchHistoryDto, UpdateWatchHistoryDto } from './dto/watch-history.dto';
import { WatchHistoryService } from './watch-history.service';

@ApiTags('watch-history')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('watch-history')
export class WatchHistoryController {
  constructor(private readonly history: WatchHistoryService) {}

  @Get()
  @ApiOperation({ summary: 'История просмотров пользователя' })
  list(@CurrentUser() user: AuthUser) {
    return this.history.list(user.id);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Добавить/обновить запись истории (идемпотентно по filmId)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateWatchHistoryDto) {
    return this.history.create(user.id, dto);
  }

  @Patch(':filmId')
  @ApiOperation({ summary: 'Обновить прогресс/статус; filmId — kinopoisk ID' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('filmId') filmId: string,
    @Body() dto: UpdateWatchHistoryDto,
  ) {
    return this.history.update(user.id, filmId, dto);
  }

  @Delete(':filmId')
  @ApiOperation({ summary: 'Удалить запись истории (идемпотентно)' })
  remove(@CurrentUser() user: AuthUser, @Param('filmId') filmId: string) {
    return this.history.remove(user.id, filmId);
  }
}

