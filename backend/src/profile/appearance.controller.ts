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
import { UpdateAppearanceDto } from './dto/appearance.dto';
import { SettingsService } from './settings.service';

@ApiTags('appearance')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('appearance')
export class AppearanceController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Внешний вид клиента: themeMode + палитра colors' })
  get(@CurrentUser() user: AuthUser) {
    return this.settings.getAppearance(user.id);
  }

  @Put()
  @ApiOperation({ summary: 'Заменить внешний вид; шлёт settings.updated' })
  put(@CurrentUser() user: AuthUser, @Body() dto: UpdateAppearanceDto) {
    return this.settings.updateAppearance(user.id, dto);
  }

  @Patch()
  @ApiOperation({ summary: 'Частично изменить внешний вид; шлёт settings.updated' })
  patch(@CurrentUser() user: AuthUser, @Body() dto: UpdateAppearanceDto) {
    return this.settings.updateAppearance(user.id, dto);
  }

  @Delete()
  @ApiOperation({ summary: 'Сбросить внешний вид' })
  reset(@CurrentUser() user: AuthUser) {
    return this.settings.resetAppearance(user.id);
  }
}

