import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminLinkCodesController } from './admin-link-codes.controller';
import { LinkController } from './link.controller';
import { LinkService } from './link.service';

@Module({
  imports: [AuthModule],
  controllers: [LinkController, AdminLinkCodesController],
  providers: [LinkService],
  exports: [LinkService],
})
export class LinkModule {}

