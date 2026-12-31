import {
  Controller,
  Delete,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { AdminDevicesQueryDto } from './dto/admin-devices.query.dto';
import { DevicesService } from './devices.service';

@ApiTags('admin: devices')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin')
@Controller('admin/devices')
export class AdminDevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @ApiOperation({ summary: 'Все устройства, включая ещё не привязанные ТВ' })
  list(@Query() query: AdminDevicesQueryDto) {
    return this.devices.adminList(query);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить устройство (сессии и события сохраняются, ссылка deviceId обнуляется)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.devices.adminRemove(id, actor, req.ip);
  }
}

