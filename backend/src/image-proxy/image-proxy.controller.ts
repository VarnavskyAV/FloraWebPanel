import {
  Controller,
  Get,
  Param,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ImageProxyService } from './image-proxy.service';

/**
 * Публичный прокси изображений.
 *
 * Nginx (см. nginx/conf.d/flora.conf):
 *   /images/<path>               → backend /api/v1/images/<path>
 *   /get-kinopoisk-image/<path>  → backend /api/v1/images/get-kinopoisk-image/<path>
 */
@ApiTags('images')
@Controller('images')
export class ImageProxyController {
  constructor(private readonly images: ImageProxyService) {}

  @Get('*path')
  @ApiOperation({
    summary:
      'Прокси постера Kinopoisk (следует 302 на avatars.mds.yandex.net). ' +
      'Публичные URL: /images/<path> и /get-kinopoisk-image/<path>',
  })
  async proxy(
    @Param('path') path: string | string[],
    @Res() res: Response,
  ): Promise<void> {
    const image = await this.images.fetchImage(path);
    // Изображения в прокси неизменяемы по URL; условный запрос не требуется, но Vary полезен для будущих форматов.
    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Content-Length', image.buffer.length);
    res.setHeader('Cache-Control', this.images.cacheControl());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Disposition', 'inline');
    res.vary('Accept');
    res.status(200).end(image.buffer);
  }
}
