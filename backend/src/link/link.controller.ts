import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { getRequestMeta } from '../common/request-meta';
import { LinkConfirmDto, LinkRequestDto, LinkStatusQueryDto } from './dto/link.dto';
import { LinkService } from './link.service';

@ApiTags('link')
@Controller('link')
export class LinkController {
  constructor(private readonly link: LinkService) {}

  @Post('request')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'ТВ запрашивает 6-символьный код сопряжения (TTL 5 минут)' })
  request(@Body() dto: LinkRequestDto) {
    return this.link.request(dto);
  }

  @Get('status')
  @Throttle({ default: { limit: 90, ttl: 60_000 } })
  @ApiOperation({
    summary: 'ТВ опрашивает статус; после подтверждения одним ответом получает JWT (код одноразовый)',
  })
  status(@Query() query: LinkStatusQueryDto, @Req() req: Parameters<typeof getRequestMeta>[0]) {
    return this.link.status(query.code, getRequestMeta(req));
  }

  @Post('confirm')
  @HttpCode(200)
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Залогиненный телефон подтверждает код (защита от брутфорса: 5/мин)' })
  confirm(@Body() dto: LinkConfirmDto, @CurrentUser() user: AuthUser) {
    return this.link.confirm(dto.code, user.id);
  }
}

