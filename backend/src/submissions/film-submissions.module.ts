import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilmsModule } from '../films/films.module';
import { KinopoiskModule } from '../kinopoisk/kinopoisk.module';
import { AdminFilmSubmissionsController } from './admin-film-submissions.controller';
import { FilmSubmissionsController } from './film-submissions.controller';
import { FilmSubmissionsService } from './film-submissions.service';

@Module({
  imports: [AuthModule, FilmsModule, KinopoiskModule],
  controllers: [FilmSubmissionsController, AdminFilmSubmissionsController],
  providers: [FilmSubmissionsService],
  exports: [FilmSubmissionsService],
})
export class FilmSubmissionsModule {}

