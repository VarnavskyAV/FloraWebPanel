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
import { AuditService } from '../audit/audit.service';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { AdminLinkCodesQueryDto } from './dto/link.dto';
import { LinkService } from './link.service';

@ApiTags('admin: link codes')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin')
@Controller('admin/link-codes')
export class AdminLinkCodesController {
  constructor(
    private readonly link: LinkService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Коды сопряжения ТВ ↔ телефон' })
  list(@Query() query: AdminLinkCodesQueryDto) {
    return this.link.adminList(query);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Отменить ещё не использованный код' })
  async cancel(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    const result = await this.link.adminCancel(id);
    await this.audit.record({
      actor,
      action: 'link_code.cancel',
      entityType: 'device_link_code',
      entityId: id,
      metadata: { cancelled: result.cancelled },
      ip: req.ip,
    });
    return result;
  }
}
