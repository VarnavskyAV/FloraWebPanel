import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { API_ROLES, ApiRole } from '../../common/roles';

export class UpdateUserRoleDto {
  @ApiProperty({ enum: API_ROLES, example: 'moderator' })
  @IsIn(API_ROLES)
  role: ApiRole;
}

