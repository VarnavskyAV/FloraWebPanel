import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const RELATION_TYPES = ['related', 'sequel', 'prequel', 'same_universe', 'external_page'] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

const EXTERNAL_URL_PATTERN = /^https?:\/\//i;

export class CreateFilmRelationDto {
  @ApiProperty({ enum: RELATION_TYPES, example: 'sequel' })
  @IsIn(RELATION_TYPES)
  relationType: RelationType;

  @ApiPropertyOptional({
    description: 'UUID фильма или его kinopoisk ID. Взаимоисключающе необязателен с externalUrl',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetFilmId?: string | null;

  @ApiPropertyOptional({ example: 'https://www.kinopoisk.ru/film/301/' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(EXTERNAL_URL_PATTERN, { message: 'externalUrl must start with http(s)://' })
  externalUrl?: string | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ default: 100, minimum: 0, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class UpdateFilmRelationDto {
  @ApiPropertyOptional({ enum: RELATION_TYPES })
  @IsOptional()
  @IsIn(RELATION_TYPES)
  relationType?: RelationType;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetFilmId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(EXTERNAL_URL_PATTERN, { message: 'externalUrl must start with http(s)://' })
  externalUrl?: string | null;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string | null;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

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

