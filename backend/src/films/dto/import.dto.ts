import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

const toBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' || value === true || value === '1' ? true : value === 'false' || value === false || value === '0' ? false : value;

export class ImportFilmsQueryDto {
  @ApiPropertyOptional({
    default: false,
    description: 'true — только preview diff, без записи в БД и без film_import_log',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  dryRun?: boolean;

  @ApiPropertyOptional({
    description: 'Переопределяет версию источника для всего импорта',
    maxLength: 128,
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceVersion?: string;
}

export const IMPORT_LOG_ACTIONS = ['created', 'updated', 'unchanged', 'failed'] as const;
export type ImportLogAction = (typeof IMPORT_LOG_ACTIONS)[number];

export class ImportLogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: IMPORT_LOG_ACTIONS })
  @IsOptional()
  @IsIn(IMPORT_LOG_ACTIONS)
  action?: ImportLogAction;

  @ApiPropertyOptional({ example: 301 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  kinopoiskId?: number;
}

