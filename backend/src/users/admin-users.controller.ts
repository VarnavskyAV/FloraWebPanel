import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { ListUsersQueryDto } from './dto/list-users.query.dto';
import { ResetUserDto } from './dto/reset-user.dto';
import { UpdateAdminUserDto } from './dto/update-admin-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';
import { UsersService } from './users.service';

@ApiTags('admin: users')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Список пользователей: поиск, фильтры по роли и статусу' })
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Карточка пользователя: устройства и счётчики (без персональных событий)' })
  findOne(@Param('id') id: string) {
    return this.users.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Редактировать учётную запись, даты активности и отображаемые счётчики (без изменения роли/статуса)',
  })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.users.update(id, dto, actor, req.ip);
  }

  @Post(':id/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Очистить данные пользователя в ноль, сохранив аккаунт: активность, историю, избранное, сессии, устройства, коды и токены',
  })
  reset(
    @Param('id') id: string,
    @Body() dto: ResetUserDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.users.reset(id, dto, actor, req.ip);
  }

  @Patch(':id/role')
  @ApiOperation({ summary: 'Сменить роль пользователя (защита последнего администратора)' })
  updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.users.updateRole(id, dto, actor, req.ip);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Заблокировать/разблокировать аккаунт; блокировка отзывает refresh-токены и сокеты' })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.users.updateStatus(id, dto, actor, req.ip);
  }
}
