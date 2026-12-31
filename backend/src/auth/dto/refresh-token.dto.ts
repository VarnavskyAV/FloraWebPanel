import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RefreshTokenDto {
  @ApiProperty({ description: 'Непрозрачный refresh-токен, полученный при login/register/refresh' })
  @IsString()
  @MaxLength(512)
  refreshToken: string;
}

export class LogoutDto {
  @ApiPropertyOptional({ description: 'Если передан — отзывается вся цепочка ротации этого токена' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  refreshToken?: string;
}

