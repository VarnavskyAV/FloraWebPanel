import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { DEVICE_TYPES, ApiDeviceType } from './device.dto';

export class AdminDevicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Поиск по имени, fingerprint или email владельца' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  q?: string;

  @ApiPropertyOptional({ enum: DEVICE_TYPES })
  @IsOptional()
  @IsIn(DEVICE_TYPES)
  type?: ApiDeviceType;
}

