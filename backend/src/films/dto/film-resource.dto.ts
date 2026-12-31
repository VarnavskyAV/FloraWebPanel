import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const RESOURCE_TYPES = ['stream', 'page', 'trailer', 'buy', 'rent'] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

const URL_PATTERN = /^(https?:\/\/|magnet:\?)/i;

export class CreateFilmResourceDto {
  @ApiProperty({ example: 'ivi', maxLength: 64 })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  provider: string;

  @ApiProperty({ enum: RESOURCE_TYPES, example: 'stream' })
  @IsIn(RESOURCE_TYPES)
  resourceType: ResourceType;

  @ApiPropertyOptional({ example: 'Смотреть на Иви', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiProperty({ example: 'https://www.ivi.ru/watch/301' })
  @IsString()
  @MaxLength(2048)
  @Matches(URL_PATTERN, { message: 'url must start with http(s):// or magnet:?' })
  url: string;

  @ApiPropertyOptional({ example: 'ru', maxLength: 32 })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  language?: string;

  @ApiPropertyOptional({ example: '1080p', maxLength: 32 })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  quality?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isOfficial?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 100, minimum: 0, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  priority?: number;

  @ApiPropertyOptional({ example: { season: 1, audio: 'Dolby' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class UpdateFilmResourceDto {
  @ApiPropertyOptional({ maxLength: 64 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  provider?: string;

  @ApiPropertyOptional({ enum: RESOURCE_TYPES })
  @IsOptional()
  @IsIn(RESOURCE_TYPES)
  resourceType?: ResourceType;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(URL_PATTERN, { message: 'url must start with http(s):// or magnet:?' })
  url?: string;

  @ApiPropertyOptional({ maxLength: 32, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  language?: string | null;

  @ApiPropertyOptional({ maxLength: 32, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  quality?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isOfficial?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  priority?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown> | null;
}

