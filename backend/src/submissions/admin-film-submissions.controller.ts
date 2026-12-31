import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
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
import {
  AdminSubmissionsQueryDto,
  ApproveFilmSubmissionDto,
  RejectFilmSubmissionDto,
} from './dto/film-submission.dto';
import { FilmSubmissionsService } from './film-submissions.service';

@ApiTags('admin: film submissions')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/film-submissions')
export class AdminFilmSubmissionsController {
  constructor(private readonly submissions: FilmSubmissionsService) {}

  @Get()
  @ApiOperation({ summary: 'Очередь пользовательских заявок на фильмы' })
  list(@Query() query: AdminSubmissionsQueryDto) {
    return this.submissions.adminList(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Заявка целиком, включая payload для проверки' })
  get(@Param('id') id: string) {
    return this.submissions.adminGet(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Одобрить заявку: импортировать payload или запросить фильм по kinopoiskId и импортировать его',
  })
  approve(
    @Param('id') id: string,
    @Body() dto: ApproveFilmSubmissionDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.submissions.approve(id, dto, actor, req.ip);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Отклонить заявку с необязательным комментарием' })
  reject(
    @Param('id') id: string,
    @Body() dto: RejectFilmSubmissionDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: { ip?: string },
  ) {
    return this.submissions.reject(id, dto, actor, req.ip);
  }
}

