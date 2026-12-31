import { Global, Module } from '@nestjs/common';
import { KinopoiskSettingsService } from './kinopoisk-settings.service';

@Global()
@Module({
  providers: [KinopoiskSettingsService],
  exports: [KinopoiskSettingsService],
})
export class KinopoiskSettingsModule {}

