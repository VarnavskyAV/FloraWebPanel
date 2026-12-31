import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { UpdateSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Настройки пользователя (language, theme)' })
  get(@CurrentUser() user: AuthUser) {
    return this.settings.getSettings(user.id);
  }

  @Put()
  @ApiOperation({ summary: 'Создать/заменить настройки; шлёт settings.updated' })
  put(@CurrentUser() user: AuthUser, @Body() dto: UpdateSettingsDto) {
    return this.settings.updateSettings(user.id, dto);
  }

  @Patch()
  @ApiOperation({ summary: 'Частично изменить настройки; шлёт settings.updated' })
  patch(@CurrentUser() user: AuthUser, @Body() dto: UpdateSettingsDto) {
    return this.settings.updateSettings(user.id, dto);
  }

  @Delete()
  @ApiOperation({ summary: 'Сбросить настройки к значениям по умолчанию' })
  reset(@CurrentUser() user: AuthUser) {
    return this.settings.resetSettings(user.id);
  }
}

