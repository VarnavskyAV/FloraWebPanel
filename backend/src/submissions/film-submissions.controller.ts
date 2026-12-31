import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser } from '../common/auth-user.decorator';
import {
  CreateFilmSubmissionDto,
  MySubmissionsQueryDto,
} from './dto/film-submission.dto';
import { FilmSubmissionsService } from './film-submissions.service';

@ApiTags('film-submissions')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('film-submissions')
export class FilmSubmissionsController {
  constructor(private readonly submissions: FilmSubmissionsService) {}

  @Post()
  @HttpCode(201)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Пользователь предлагает фильм: kinopoiskId и/или сырой JSON Кинопоиска. ' +
      'Заявка попадает в модерацию и не изменяет каталог до одобрения',
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFilmSubmissionDto) {
    return this.submissions.create(user.id, dto);
  }

  @Get('my')
  @ApiOperation({ summary: 'Мои заявки на фильмы и статусы их рассмотрения' })
  listMine(@CurrentUser() user: AuthUser, @Query() query: MySubmissionsQueryDto) {
    return this.submissions.listMine(user.id, query);
  }
}

