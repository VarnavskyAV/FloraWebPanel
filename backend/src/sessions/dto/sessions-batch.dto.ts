import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  MinLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** 31 день — защита от переполнения INT и мусорных значений. */
export const MAX_SESSION_DURATION_SECONDS = 31 * 24 * 60 * 60;

export class SessionItemDto {
  @ApiProperty({ example: 'tv-session-2026-12-31', maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  sessionId: string;

  @ApiProperty({ example: '2026-12-31T12:00:00.000Z' })
  @IsISO8601()
  startedAt: string;

  @ApiPropertyOptional({ example: '2026-12-31T13:42:10.000Z' })
  @IsOptional()
  @IsISO8601()
  endedAt?: string;

  @ApiPropertyOptional({
    description: 'Если не передан, но есть endedAt — вычисляется как endedAt − startedAt',
    minimum: 0,
    maximum: MAX_SESSION_DURATION_SECONDS,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_SESSION_DURATION_SECONDS)
  durationSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  deviceId?: string;
}

export class SessionsBatchDto {
  @ApiProperty({ type: [SessionItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => SessionItemDto)
  sessions: SessionItemDto[];
}

