import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListFilmsQueryDto } from './dto/list-films.query.dto';
import { FilmsService } from './films.service';

@ApiTags('films')
@Controller('films')
export class FilmsController {
  constructor(private readonly films: FilmsService) {}

  @Get()
  @ApiOperation({
    summary: 'Публичный каталог: поиск, фильтры, сортировка; заблокированные фильмы скрыты',
  })
  list(@Query() query: ListFilmsQueryDto) {
    return this.films.listPublic(query);
  }

  @Get(':id/raw')
  @ApiOperation({
    summary: 'Сырой JSON источника отдельным эндпоинтом (для заблокированного фильма — 404)',
  })
  raw(@Param('id') id: string) {
    return this.films.raw(id);
  }

  @Get(':id/resources')
  @ApiOperation({ summary: 'Активные внешние ресурсы фильма, сортировка по priority' })
  resources(@Param('id') id: string) {
    return this.films.resources(id);
  }

  @Get(':id/relations')
  @ApiOperation({ summary: 'Связанные фильмы и внешние страницы; заблокированные цели скрыты' })
  relations(@Param('id') id: string) {
    return this.films.relations(id);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Карточка фильма: нормализованная схема + активные resources + relations. id — UUID или kinopoiskId',
  })
  findOne(@Param('id') id: string) {
    return this.films.findPublic(id);
  }
}

