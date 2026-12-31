import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/auth-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { BlocklistService } from './blocklist.service';
import {
  BlocklistQueryDto,
  CreateBlocklistDto,
  UpdateBlocklistDto,
} from './dto/blocklist.dto';

@ApiTags('admin: blocklist')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/blocklist')
export class AdminBlocklistController {
  constructor(private readonly blocklist: BlocklistService) {}

  @Get()
  @ApiOperation({ summary: 'Блоклист контента (предмодерация по kinopoiskId)' })
  list(@Query() query: BlocklistQueryDto) {
    return this.blocklist.list(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Добавить/активировать запись; существующий фильм сразу блокируется, новые импорты приходят заблокированными',
  })
  create(
    @Body() dto: CreateBlocklistDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.blocklist.create(dto, actor, req.ip);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Изменить запись; isActive=true повторно применяет блокировку к фильму' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateBlocklistDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.blocklist.update(id, dto, actor, req.ip);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить запись блоклиста (сам фильм не разблокируется)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.blocklist.remove(id, actor, req.ip);
  }
}

