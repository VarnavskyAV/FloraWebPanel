import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilmsModule } from '../films/films.module';
import { AllohaApiClient } from './alloha-api.client';
import { AllohaQueueWorker } from './alloha-queue.worker';
import { AllohaSettingsService } from './alloha-settings.service';
import { AllohaController } from './alloha.controller';
import { AllohaService } from './alloha.service';

@Module({
  imports: [AuthModule, FilmsModule],
  controllers: [AllohaController],
  providers: [AllohaApiClient, AllohaSettingsService, AllohaQueueWorker, AllohaService],
  exports: [AllohaApiClient],
})
export class AllohaModule {}
