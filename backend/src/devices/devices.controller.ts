import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { RegisterDeviceDto, UpdateDeviceDto } from './dto/device.dto';
import { DevicesService } from './devices.service';

@ApiTags('devices')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @ApiOperation({ summary: 'Устройства текущего пользователя' })
  list(@CurrentUser() user: AuthUser) {
    return this.devices.listForUser(user.id);
  }

  @Post()
  @ApiOperation({
    summary: 'Зарегистрировать устройство или обновить heartbeat (идемпотентно по fingerprint)',
  })
  register(@CurrentUser() user: AuthUser, @Body() dto: RegisterDeviceDto) {
    return this.devices.register(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Переименовать устройство / обновить last_seen_at' })
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateDeviceDto) {
    return this.devices.update(user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить своё устройство' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.devices.remove(user.id, id);
  }
}

