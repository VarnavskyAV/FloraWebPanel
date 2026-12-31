import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service';
import { AuthUser, CurrentUser } from '../common/auth-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { SetAttributeDto } from './dto/attribute.dto';
import { BlockFilmDto } from './dto/block-film.dto';
import {
  CreateFilmRelationDto,
  UpdateFilmRelationDto,
} from './dto/film-relation.dto';
import { CreateFilmResourceDto, UpdateFilmResourceDto } from './dto/film-resource.dto';
import { ImportFilmsQueryDto, ImportLogQueryDto } from './dto/import.dto';
import { AdminListFilmsQueryDto } from './dto/list-films.query.dto';
import { UpdateFilmDto } from './dto/update-film.dto';
import { FilmImportService } from './film-import.service';
import { FilmsAdminService } from './films-admin.service';
import { FilmsService } from './films.service';

type HttpRequestMeta = { ip?: string };

@ApiTags('admin: films')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/films')
export class AdminFilmsController {
  constructor(
    private readonly films: FilmsService,
    private readonly moviesAdmin: FilmsAdminService,
    private readonly imports: FilmImportService,
    private readonly audit: AuditService,
  ) {}

  // ВАЖНО: 'import' и 'import-log' объявлены до ':id', иначе Express примет их за id фильма.
  @Post('import')
  @HttpCode(200)
  @ApiBody({
    description:
      'Один объект Кинопоиска или массив объектов. Обязателен только kinopoiskId; ' +
      'неизвестные поля сохраняются в raw_json. dryRun=true возвращает preview diff без записи.',
    schema: {
      oneOf: [
        { type: 'object', additionalProperties: true },
        { type: 'array', items: { type: 'object', additionalProperties: true } },
      ],
    },
  })
  @ApiOperation({
    summary: 'Импорт фильмов: идемпотентный UPSERT, защита ручных правок, построчные ошибки',
  })
  importFilms(
    @Body() body: unknown,
    @Query() query: ImportFilmsQueryDto,
    @Headers('x-source-version') headerSourceVersion: string | undefined,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.imports.importMany(body, {
      actor,
      ip: req.ip,
      dryRun: query.dryRun === true,
      sourceVersionOverride: headerSourceVersion?.slice(0, 128) || query.sourceVersion,
    });
  }

  @Get('import-log')
  @ApiOperation({ summary: 'Журнал импорта/ошибок по строкам' })
  importLog(@Query() query: ImportLogQueryDto) {
    return this.imports.listLog(query);
  }

  @Get()
  @ApiOperation({ summary: 'Фильмы для админки: поиск, фильтры, source, blocked' })
  list(@Query() query: AdminListFilmsQueryDto) {
    return this.films.listAdmin(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Полная карточка фильма со всеми вкладками' })
  detail(@Param('id') id: string) {
    return this.films.getAdminFilm(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Ручное редактирование нормализованных полей; поле попадает в fieldOverrides и защищается от resync',
  })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateFilmDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.updateFilm(id, dto, actor, req.ip);
  }

  @Post(':id/resync')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Resync: применить свежий raw JSON (из тела, API Кинопоиска при наличии токена или сохранённый) без затирания ручных правок',
  })
  async resync(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    const result = await this.imports.resync(id, body, { actor, ip: req.ip });
    return {
      film: await this.films.getAdminFilm(result.filmId),
      resync: { source: result.source, warning: result.warning, item: result.item },
    };
  }

  @Post(':id/block')
  @HttpCode(200)
  @ApiOperation({ summary: 'Заблокировать/разблокировать фильм; аудит и скрытие из публичного API' })
  block(
    @Param('id') id: string,
    @Body() dto: BlockFilmDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.blockFilm(id, dto, actor, req.ip);
  }

  @Put(':id/attributes/:key')
  @ApiOperation({ summary: 'Установить/заменить доп. атрибут фильма (JSONB)' })
  setAttribute(
    @Param('id') id: string,
    @Param('key') key: string,
    @Body() dto: SetAttributeDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.setAttribute(id, key, dto, actor, req.ip);
  }

  @Delete(':id/attributes/:key')
  @ApiOperation({ summary: 'Удалить доп. атрибут' })
  deleteAttribute(
    @Param('id') id: string,
    @Param('key') key: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.deleteAttribute(id, key, actor, req.ip);
  }

  @Post(':id/resources')
  @ApiOperation({ summary: 'Добавить внешний ресурс для просмотра' })
  createResource(
    @Param('id') id: string,
    @Body() dto: CreateFilmResourceDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.createResource(id, dto, actor, req.ip);
  }

  @Patch(':id/resources/:resourceId')
  @ApiOperation({ summary: 'Изменить ресурс (включая isActive/priority)' })
  updateResource(
    @Param('id') id: string,
    @Param('resourceId') resourceId: string,
    @Body() dto: UpdateFilmResourceDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.updateResource(id, resourceId, dto, actor, req.ip);
  }

  @Delete(':id/resources/:resourceId')
  @ApiOperation({ summary: 'Удалить ресурс' })
  deleteResource(
    @Param('id') id: string,
    @Param('resourceId') resourceId: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.deleteResource(id, resourceId, actor, req.ip);
  }

  @Post(':id/relations')
  @ApiOperation({
    summary: 'Добавить связь: targetFilmId (UUID или kinopoisk ID) ИЛИ externalUrl',
  })
  createRelation(
    @Param('id') id: string,
    @Body() dto: CreateFilmRelationDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.createRelation(id, dto, actor, req.ip);
  }

  @Patch(':id/relations/:relationId')
  @ApiOperation({ summary: 'Изменить связь' })
  updateRelation(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @Body() dto: UpdateFilmRelationDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.updateRelation(id, relationId, dto, actor, req.ip);
  }

  @Delete(':id/relations/:relationId')
  @ApiOperation({ summary: 'Удалить связь' })
  deleteRelation(
    @Param('id') id: string,
    @Param('relationId') relationId: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: HttpRequestMeta,
  ) {
    return this.moviesAdmin.deleteRelation(id, relationId, actor, req.ip);
  }
}

