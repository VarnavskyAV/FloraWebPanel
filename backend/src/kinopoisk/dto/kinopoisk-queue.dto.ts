import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export const KINOPOISK_QUEUE_STATUSES = ['pending', 'processing', 'done', 'failed'] as const;
export type ApiKinopoiskQueueStatus = (typeof KINOPOISK_QUEUE_STATUSES)[number];

const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' || value === true || value === '1'
    ? true
    : value === 'false' || value === false || value === '0'
      ? false
      : value;

export class FetchKinopoiskFilmQueryDto {
  @ApiPropertyOptional({ default: false, description: 'true — только показать diff, не сохранять фильм' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  dryRun?: boolean;
}

export class EnqueueKinopoiskDto {
  @ApiPropertyOptional({
    type: [Number],
    description: 'Список kinopoiskId. Вместе с from/to можно передать оба варианта — они объединяются.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2_147_483_647, { each: true })
  kinopoiskIds?: number[];

  @ApiPropertyOptional({ description: 'Начало диапазона kinopoiskId (включительно)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  from?: number;

  @ApiPropertyOptional({ description: 'Конец диапазона kinopoiskId (включительно)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  to?: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Перезапросить уже добавленные/обработанные kinopoiskId (кроме выполняющихся сейчас)',
  })
  @IsOptional()
  @IsBoolean()
  refetch?: boolean;
}

export class KinopoiskQueueQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: KINOPOISK_QUEUE_STATUSES })
  @IsOptional()
  @IsIn(KINOPOISK_QUEUE_STATUSES)
  status?: ApiKinopoiskQueueStatus;

  @ApiPropertyOptional({ description: 'Фильтр по kinopoiskId' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  kinopoiskId?: number;
}

