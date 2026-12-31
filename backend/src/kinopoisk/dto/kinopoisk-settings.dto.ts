import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Несекретные настройки интеграции. KINOPOISK_API_TOKEN сюда не входит:
 * ключ хранится только в окружении сервера.
 */
export class UpdateKinopoiskSettingsDto {
  @ApiPropertyOptional({ description: 'Обрабатывать очередь загрузки автоматически' })
  @IsOptional()
  @IsBoolean()
  autoEnabled?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 1440, default: 60 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  autoIntervalMinutes?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 25, default: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(25)
  autoBatchSize?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 60000, default: 1500 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60_000)
  autoDelayMs?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 10, default: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  autoMaxAttempts?: number;

  @ApiPropertyOptional({ description: 'Переписывать URL постеров на публичный origin прокси' })
  @IsOptional()
  @IsBoolean()
  imageProxyEnabled?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    example: 'https://api.dispatcherio.ru',
    description:
      'Публичный origin для прокси изображений. Если не задан — используется IMAGE_PROXY_BASE_URL/APP_PUBLIC_URL. ' +
      'Домен должен обслуживать /images/ и /get-kinopoisk-image/ через Nginx этого стека.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  @Matches(/^https?:\/\/[^\s]+$/i, { message: 'imageProxyBaseUrl must be an http(s) origin' })
  imageProxyBaseUrl?: string | null;
}

