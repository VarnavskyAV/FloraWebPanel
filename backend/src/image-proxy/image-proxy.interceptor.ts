import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, mergeMap } from 'rxjs';
import { ImageProxyService } from './image-proxy.service';

/**
 * Глобально переписывает ссылки на постеры в JSON-ответах до сериализации.
 * Не применяется к отдаче самого прокси-контроллера (@Res) и к сырым данным.
 */
@Injectable()
export class ImageProxyInterceptor implements NestInterceptor {
  constructor(private readonly images: ImageProxyService) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(mergeMap(async (data) => this.images.rewriteResponse(data)));
  }
}

