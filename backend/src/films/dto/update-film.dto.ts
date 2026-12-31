import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

const OptionalString = (maxLength?: number): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({ type: String, ...(maxLength ? { maxLength } : {}), nullable: true }),
    IsOptional(),
    IsString(),
    ...(maxLength ? [MaxLength(maxLength)] : []),
  );

const OptionalInt = (): PropertyDecorator =>
  applyDecorators(ApiPropertyOptional({ type: Number, nullable: true }), IsOptional(), IsInt());

const OptionalFloat = (): PropertyDecorator =>
  applyDecorators(ApiPropertyOptional({ type: Number, nullable: true }), IsOptional(), IsNumber());

const OptionalBoolean = (): PropertyDecorator =>
  applyDecorators(ApiPropertyOptional({ type: Boolean, nullable: true }), IsOptional(), IsBoolean());

/**
 * PATCH /admin/films/:id — только нормализованные поля.
 * Каждое переданное поле добавляется в fieldOverrides и больше не затирается resync.
 * source='manual' включает полную блокировку нормализации; 'kinopoisk'/'mixed' снимают её.
 */
export class UpdateFilmDto {
  @OptionalString(128) kinopoiskHdId?: string | null;
  @OptionalString(64) imdbId?: string | null;
  @OptionalString() nameRu?: string | null;
  @OptionalString() nameEn?: string | null;
  @OptionalString() nameOriginal?: string | null;
  @OptionalString(64) type?: string | null;
  @OptionalInt() year?: number | null;
  @OptionalInt() startYear?: number | null;
  @OptionalInt() endYear?: number | null;
  @OptionalInt() filmLength?: number | null;
  @OptionalString() slogan?: string | null;
  @OptionalString() description?: string | null;
  @OptionalString() shortDescription?: string | null;
  @OptionalString() editorAnnotation?: string | null;
  @OptionalFloat() ratingKinopoisk?: number | null;
  @OptionalInt() ratingKinopoiskVotes?: number | null;
  @OptionalFloat() ratingImdb?: number | null;
  @OptionalInt() ratingImdbVotes?: number | null;
  @OptionalFloat() ratingFilmCritics?: number | null;
  @OptionalString(32) ratingAgeLimits?: string | null;
  @OptionalString(32) ratingMpaa?: string | null;
  @OptionalString() posterUrl?: string | null;
  @OptionalString() posterUrlPreview?: string | null;
  @OptionalString() coverUrl?: string | null;
  @OptionalString() logoUrl?: string | null;
  @OptionalString() webUrl?: string | null;
  @OptionalBoolean() serial?: boolean | null;
  @OptionalBoolean() shortFilm?: boolean | null;
  @OptionalBoolean() completed?: boolean | null;
  @OptionalBoolean() hasImax?: boolean | null;
  @OptionalBoolean() has3D?: boolean | null;

  @ApiPropertyOptional({
    enum: ['kinopoisk', 'manual', 'mixed'],
    description:
      'manual — включить полную ручную блокировку (resync не меняет нормализованные поля). ' +
      'kinopoisk или mixed — снять блокировку; итоговый source пересчитывается: ' +
      'manual при блокировке, mixed при наличии fieldOverrides, иначе kinopoisk.',
  })
  @IsOptional()
  @IsIn(['kinopoisk', 'manual', 'mixed'])
  source?: 'kinopoisk' | 'manual' | 'mixed';

  @ApiPropertyOptional({
    type: [String],
    description: 'Нормализованные страны. Переданный массив заменяет список и защищается от resync.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  countries?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Нормализованные жанры. Переданный массив заменяет список и защищается от resync.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  genres?: string[];
}
