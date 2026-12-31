import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ALLOHA_LIST_TYPES, type AllohaListType } from '../alloha.constants';

export class UpdateAllohaSettingsDto {
  @ApiPropertyOptional({
    nullable: true,
    maxLength: 255,
    description: 'Токен Alloha API. Пустая строка или null очищают сохранённый токен.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  token?: string | null;

  @ApiPropertyOptional({ description: 'Автоматически ставить следующие страницы списка в очередь' })
  @IsOptional()
  @IsBoolean()
  autoEnabled?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 1440, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  autoIntervalMinutes?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  autoPagesPerRun?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 60000, default: 500 })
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

  @ApiPropertyOptional({ enum: ALLOHA_LIST_TYPES, default: 'movie' })
  @IsOptional()
  @IsIn([...ALLOHA_LIST_TYPES])
  autoList?: AllohaListType;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 1000000,
    default: 1,
    description: 'Следующая страница, которую авто-режим поставит в очередь',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  autoNextPage?: number;
}
