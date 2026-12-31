import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminDevicesController } from './admin-devices.controller';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';

@Module({
  imports: [AuthModule],
  controllers: [DevicesController, AdminDevicesController],
  providers: [DevicesService],
  exports: [DevicesService],
})
export class DevicesModule {}

