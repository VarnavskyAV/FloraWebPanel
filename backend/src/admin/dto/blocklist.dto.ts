import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export class BlocklistQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Поиск по kinopoiskId, названию или причине' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

export class CreateBlocklistDto {
  @ApiProperty({ example: 301 })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  kinopoiskId: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional({ example: 'Нарушение прав правообладателя', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateBlocklistDto {
  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string | null;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string | null;

  @ApiPropertyOptional({ description: 'Снятие флага НЕ разблокирует уже заблокированный фильм автоматически' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

