import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export const FILM_SUBMISSION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApiFilmSubmissionStatus = (typeof FILM_SUBMISSION_STATUSES)[number];

export class CreateFilmSubmissionDto {
  @ApiPropertyOptional({
    example: 666,
    description: 'kinopoiskId фильма. Если не указан, берётся из payload.kinopoiskId.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  kinopoiskId?: number;

  @ApiPropertyOptional({
    description:
      'Сырой JSON карточки Кинопоиска (как при импорте), необязателен. ' +
      'Если payload не передан, при одобрении backend сам запросит фильм по kinopoiskId.',
    type: 'object',
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Нашёл постер и описание', maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class MySubmissionsQueryDto extends PaginationQueryDto {}

export class AdminSubmissionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: FILM_SUBMISSION_STATUSES })
  @IsOptional()
  @IsIn(FILM_SUBMISSION_STATUSES)
  status?: ApiFilmSubmissionStatus;
}

export class ApproveFilmSubmissionDto {
  @ApiPropertyOptional({ maxLength: 2000, description: 'Комментарий модератора к одобрению' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

export class RejectFilmSubmissionDto {
  @ApiPropertyOptional({ maxLength: 2000, description: 'Причина отклонения (видна пользователю)' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

