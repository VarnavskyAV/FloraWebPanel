import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilmsModule } from '../films/films.module';
import { AdminCollectionsController } from './admin-collections.controller';
import { CollectionsController } from './collections.controller';
import { CollectionsService } from './collections.service';

@Module({
  imports: [AuthModule, FilmsModule],
  controllers: [CollectionsController, AdminCollectionsController],
  providers: [CollectionsService],
})
export class CollectionsModule {}

