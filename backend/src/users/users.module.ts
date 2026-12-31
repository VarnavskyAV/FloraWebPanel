import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminUsersController } from './admin-users.controller';
import { ProfileController } from './profile.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminUsersController, ProfileController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}

