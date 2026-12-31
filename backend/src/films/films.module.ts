import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminFilmsController } from './admin-films.controller';
import { FilmImportService } from './film-import.service';
import { FilmsAdminService } from './films-admin.service';
import { FilmsController } from './films.controller';
import { FilmsService } from './films.service';

@Module({
  imports: [AuthModule],
  controllers: [FilmsController, AdminFilmsController],
  providers: [FilmsService, FilmsAdminService, FilmImportService],
  exports: [FilmsService, FilmImportService],
})
export class FilmsModule {}

