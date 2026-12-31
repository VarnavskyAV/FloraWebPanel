import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { API_ROLES, ApiRole } from '../../common/roles';
import { ApiUserStatus } from '../../common/user.mapper';

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Поиск по email или nickname' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: API_ROLES })
  @IsOptional()
  @IsIn(API_ROLES)
  role?: ApiRole;

  @ApiPropertyOptional({ enum: ['active', 'blocked'] })
  @IsOptional()
  @IsIn(['active', 'blocked'])
  status?: ApiUserStatus;
}

