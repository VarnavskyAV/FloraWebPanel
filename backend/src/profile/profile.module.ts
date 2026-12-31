import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AppearanceController } from './appearance.controller';
import { FavoritesController } from './favorites.controller';
import { FavoritesService } from './favorites.service';
import { ResumePointsController } from './resume-points.controller';
import { ResumePointsService } from './resume-points.service';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { WatchHistoryController } from './watch-history.controller';
import { WatchHistoryService } from './watch-history.service';

@Module({
  imports: [AuthModule],
  controllers: [
    FavoritesController,
    WatchHistoryController,
    ResumePointsController,
    SettingsController,
    AppearanceController,
  ],
  providers: [FavoritesService, WatchHistoryService, ResumePointsService, SettingsService],
  exports: [FavoritesService, WatchHistoryService, ResumePointsService, SettingsService],
})
export class ProfileModule {}

