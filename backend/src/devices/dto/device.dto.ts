import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const DEVICE_TYPES = ['tv', 'phone', 'web'] as const;
export type ApiDeviceType = (typeof DEVICE_TYPES)[number];

export class RegisterDeviceDto {
  @ApiProperty({ example: 'Гостиная (Android TV)', maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @ApiProperty({ enum: DEVICE_TYPES, example: 'tv' })
  @IsIn(DEVICE_TYPES)
  type: ApiDeviceType;

  @ApiPropertyOptional({
    description: 'Стабильный идентификатор устройства на клиенте; позволяет делать идемпотентный heartbeat',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  fingerprint?: string;
}

export class UpdateDeviceDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ enum: DEVICE_TYPES })
  @IsOptional()
  @IsIn(DEVICE_TYPES)
  type?: ApiDeviceType;
}

