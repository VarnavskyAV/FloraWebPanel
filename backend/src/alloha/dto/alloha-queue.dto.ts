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
import { ALLOHA_LIST_TYPES, type AllohaListType } from '../alloha.constants';

export const ALLOHA_QUEUE_STATUSES = ['pending', 'processing', 'done', 'failed'] as const;
export type ApiAllohaQueueStatus = (typeof ALLOHA_QUEUE_STATUSES)[number];

const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' || value === true || value === '1'
    ? true
    : value === 'false' || value === false || value === '0'
      ? false
      : value;

export class FetchAllohaFilmQueryDto {
  @ApiPropertyOptional({ default: false, description: 'true — только показать diff, не сохранять фильм' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  dryRun?: boolean;
}

export class EnqueueAllohaPagesDto {
  @ApiPropertyOptional({
    enum: ALLOHA_LIST_TYPES,
    default: 'movie',
    description: 'movie — фильмы, serial — сериалы',
  })
  @IsOptional()
  @IsIn([...ALLOHA_LIST_TYPES])
  list?: AllohaListType;

  @ApiPropertyOptional({
    type: [Number],
    description: 'Список страниц. Вместе с from/to можно передать оба варианта — они объединяются.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(1_000_000, { each: true })
  pages?: number[];

  @ApiPropertyOptional({ description: 'Начало диапазона страниц (включительно)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  from?: number;

  @ApiPropertyOptional({ description: 'Конец диапазона страниц (включительно)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  to?: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Перезапросить уже добавленные/обработанные страницы (кроме выполняющихся сейчас)',
  })
  @IsOptional()
  @IsBoolean()
  refetch?: boolean;
}

export class AllohaQueueQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ALLOHA_QUEUE_STATUSES })
  @IsOptional()
  @IsIn([...ALLOHA_QUEUE_STATUSES])
  status?: ApiAllohaQueueStatus;

  @ApiPropertyOptional({ enum: ALLOHA_LIST_TYPES, description: 'Фильтр по типу списка' })
  @IsOptional()
  @IsIn([...ALLOHA_LIST_TYPES])
  list?: AllohaListType;

  @ApiPropertyOptional({ description: 'Номер страницы очереди (не путать с пагинацией ответа)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  pageNumber?: number;
}
