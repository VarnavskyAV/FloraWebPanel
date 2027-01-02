import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ActivityCountsDto } from './activity-counts.dto';

export class UpdateAdminUserDto {
  @ApiPropertyOptional({ example: 'Алексей', minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nickname?: string;

  @ApiPropertyOptional({ example: 'user@example.com', maxLength: 320 })
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2048 })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  avatarUri?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  profileId?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  lastLoginAt?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  profileLastLoginAt?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601()
  profileCreatedAt?: string | null;

  @ApiPropertyOptional({
    type: ActivityCountsDto,
    description:
      'Итоговые отображаемые счётчики активности. Сохраняется разница с фактическим количеством записей, сами события не изменяются.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ActivityCountsDto)
  counts?: ActivityCountsDto;
}
