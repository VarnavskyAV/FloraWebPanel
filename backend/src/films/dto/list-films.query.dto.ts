import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export const FILM_SORTS = ['createdAt', 'year', 'ratingKinopoisk', 'nameRu', 'lastSyncAt'] as const;
export type FilmSort = (typeof FILM_SORTS)[number];

export class ListFilmsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Поиск по названиям, kinopoiskId, imdbId или ссылке на Кинопоиск' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  q?: string;

  @ApiPropertyOptional({ example: 1999 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  year?: number;

  @ApiPropertyOptional({ example: 'FILM' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  type?: string;

  @ApiPropertyOptional({ example: 'фантастика' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  genre?: string;

  @ApiPropertyOptional({ example: 'США' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  country?: string;

  @ApiPropertyOptional({ enum: FILM_SORTS, default: 'createdAt' })
  @IsOptional()
  @IsIn(FILM_SORTS)
  sort?: FilmSort;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}

export class AdminListFilmsQueryDto extends ListFilmsQueryDto {
  @ApiPropertyOptional({ description: 'true — только заблокированные, false — только опубликованные' })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  blocked?: boolean;

  @ApiPropertyOptional({ enum: ['kinopoisk', 'manual', 'mixed'] })
  @IsOptional()
  @IsIn(['kinopoisk', 'manual', 'mixed'])
  source?: 'kinopoisk' | 'manual' | 'mixed';

  @ApiPropertyOptional({
    description:
      'true — точное совпадение по названию или IMDb ID (без поиска по подстроке). ' +
      'Числовой kinopoiskId и ссылка на Кинопоиск всегда ищутся точно по ID',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' || value === true || value === '1'
      ? true
      : value === 'false' || value === false || value === '0'
        ? false
        : value,
  )
  @IsBoolean()
  exact?: boolean;
}
