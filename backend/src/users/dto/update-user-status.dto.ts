import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiUserStatus } from '../../common/user.mapper';

export class UpdateUserStatusDto {
  @ApiProperty({ enum: ['active', 'blocked'], example: 'blocked' })
  @IsIn(['active', 'blocked'])
  status: ApiUserStatus;

  @ApiPropertyOptional({ example: 'Нарушение правил сервиса', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

