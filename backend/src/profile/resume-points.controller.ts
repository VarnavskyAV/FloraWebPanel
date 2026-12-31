import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { CreateResumePointDto, UpdateResumePointDto } from './dto/resume-point.dto';
import { ResumePointsService } from './resume-points.service';

@ApiTags('resume-points')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('resume-points')
export class ResumePointsController {
  constructor(private readonly resume: ResumePointsService) {}

  @Get()
  @ApiOperation({ summary: 'Точки продолжения просмотра' })
  list(@CurrentUser() user: AuthUser) {
    return this.resume.list(user.id);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Upsert точки по (userId, movieId, seasonIndex, episodeIndex); шлёт resume.updated',
  })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateResumePointDto) {
    return this.resume.create(user.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить точку продолжения; шлёт resume.updated' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateResumePointDto,
  ) {
    return this.resume.update(user.id, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить точку; шлёт resume.updated' })
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.resume.remove(user.id, id);
  }
}

