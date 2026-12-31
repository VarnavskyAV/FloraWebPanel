import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export class LinkRequestDto {
  @ApiPropertyOptional({ example: 'Гостиная (Android TV)', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  deviceName?: string;

  @ApiPropertyOptional({
    description: 'Стабильный идентификатор ТВ; используется, чтобы не плодить устройства при повторном запросе',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  fingerprint?: string;
}

export class LinkConfirmDto {
  @ApiProperty({ example: 'K7M2QX', minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6)
  @Matches(/^[A-Za-z0-9]{6}$/)
  code: string;
}

export class LinkStatusQueryDto {
  @ApiProperty({ example: 'K7M2QX', minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6)
  @Matches(/^[A-Za-z0-9]{6}$/)
  code: string;
}

export const LINK_STATUSES = ['pending', 'confirmed', 'consumed', 'expired', 'cancelled'] as const;
export type ApiLinkStatus = (typeof LINK_STATUSES)[number];

export class AdminLinkCodesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: LINK_STATUSES })
  @IsOptional()
  @IsIn(LINK_STATUSES)
  status?: ApiLinkStatus;

  @ApiPropertyOptional({ description: 'Поиск по коду, имени устройства или email пользователя' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  q?: string;
}
