import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const KNOWN_EVENT_TYPES = [
  'open_app',
  'view_film',
  'add_favorite',
  'remove_favorite',
] as const;

export class ActivityEventDto {
  @ApiProperty({ example: '9f47f0f8-5a8e-4f0e-9f3e-0e7d9a4b5c6d', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  eventId: string;

  @ApiProperty({
    example: 'view_film',
    description: `Известные значения: ${KNOWN_EVENT_TYPES.join(', ')}; новые типы принимаются для расширяемости`,
    maxLength: 64,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  type: string;

  @ApiPropertyOptional({ example: '2026-12-31T12:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  timestamp?: string;

  @ApiPropertyOptional({
    example: { filmId: 301 },
    description: 'Произвольные метаданные; metadata.filmId индексируется в отдельную колонку',
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class EventsBatchDto {
  @ApiProperty({ type: [ActivityEventDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ActivityEventDto)
  events: ActivityEventDto[];

  @ApiPropertyOptional({ description: 'Необязательная привязка к устройству пользователя' })
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}

