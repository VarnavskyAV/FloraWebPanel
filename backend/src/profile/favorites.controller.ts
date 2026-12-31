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
import { CreateFavoriteDto, UpdateFavoriteDto } from './dto/favorite.dto';
import { FavoritesService } from './favorites.service';

@ApiTags('favorites')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('favorites')
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  @ApiOperation({ summary: 'Избранное пользователя' })
  list(@CurrentUser() user: AuthUser) {
    return this.favorites.list(user.id);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Добавить/обновить избранное (идемпотентно по userId+filmId)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFavoriteDto) {
    return this.favorites.create(user.id, dto);
  }

  @Patch(':filmId')
  @ApiOperation({ summary: 'Изменить запись избранного; filmId — kinopoisk ID' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('filmId') filmId: string,
    @Body() dto: UpdateFavoriteDto,
  ) {
    return this.favorites.update(user.id, filmId, dto);
  }

  @Delete(':filmId')
  @ApiOperation({ summary: 'Удалить из избранного (идемпотентно)' })
  remove(@CurrentUser() user: AuthUser, @Param('filmId') filmId: string) {
    return this.favorites.remove(user.id, filmId);
  }
}

