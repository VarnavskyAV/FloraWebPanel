import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminBlocklistController } from './admin-blocklist.controller';
import { BlocklistService } from './blocklist.service';
import { AdminSystemController } from './system.controller';

@Module({
  imports: [AuthModule],
  controllers: [AdminBlocklistController, AdminSystemController],
  providers: [BlocklistService],
})
export class AdminModule {}

