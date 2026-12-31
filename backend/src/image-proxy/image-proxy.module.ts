import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ImageProxyController } from './image-proxy.controller';
import { ImageProxyInterceptor } from './image-proxy.interceptor';
import { ImageProxyService } from './image-proxy.service';

@Global()
@Module({
  controllers: [ImageProxyController],
  providers: [
    ImageProxyService,
    ImageProxyInterceptor,
    { provide: APP_INTERCEPTOR, useClass: ImageProxyInterceptor },
  ],
  exports: [ImageProxyService],
})
export class ImageProxyModule {}

