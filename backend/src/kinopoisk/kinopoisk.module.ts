import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilmsModule } from '../films/films.module';
import { KinopoiskApiClient } from './kinopoisk-api.client';
import { KinopoiskQueueWorker } from './kinopoisk-queue.worker';
import { KinopoiskController } from './kinopoisk.controller';
import { KinopoiskService } from './kinopoisk.service';

@Module({
  imports: [AuthModule, FilmsModule],
  controllers: [KinopoiskController],
  providers: [KinopoiskApiClient, KinopoiskService, KinopoiskQueueWorker],
  exports: [KinopoiskApiClient],
})
export class KinopoiskModule {}

