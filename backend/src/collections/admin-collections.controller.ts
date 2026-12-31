import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/auth-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { CollectionsService } from './collections.service';
import {
  AddCollectionItemDto,
  AdminCollectionsQueryDto,
  CreateCollectionDto,
  ReorderCollectionDto,
  UpdateCollectionDto,
} from './dto/collection.dto';

@ApiTags('admin: collections')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/collections')
export class AdminCollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  @ApiOperation({ summary: 'Подборки с поиском и пагинацией' })
  list(@Query() query: AdminCollectionsQueryDto) {
    return this.collections.adminList(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Подборка с фильмами и позициями' })
  findOne(@Param('id') id: string) {
    return this.collections.adminGet(id);
  }

  @Post()
  @ApiOperation({ summary: 'Создать подборку' })
  create(
    @Body() dto: CreateCollectionDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.collections.create(dto, actor, req.ip);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Изменить название/описание/публичность' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCollectionDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.collections.update(id, dto, actor, req.ip);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить подборку (элементы каскадно удаляются)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.collections.remove(id, actor, req.ip);
  }

  @Post(':id/items')
  @ApiOperation({ summary: 'Добавить фильм в конец подборки (filmId — UUID или kinopoiskId)' })
  addItem(
    @Param('id') id: string,
    @Body() dto: AddCollectionItemDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.collections.addItem(id, dto, actor, req.ip);
  }

  @Delete(':id/items/:itemId')
  @ApiOperation({ summary: 'Удалить фильм из подборки и пересчитать позиции' })
  removeItem(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.collections.removeItem(id, itemId, actor, req.ip);
  }

  @Put(':id/order')
  @ApiOperation({ summary: 'Drag-n-drop: полный новый порядок внутренних UUID фильмов' })
  reorder(
    @Param('id') id: string,
    @Body() dto: ReorderCollectionDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.collections.reorder(id, dto.filmIds, actor, req.ip);
  }
}

