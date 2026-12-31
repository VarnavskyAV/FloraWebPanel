import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateAppearanceDto {
  @ApiPropertyOptional({ example: 'dark', maxLength: 32 })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  themeMode?: string;

  @ApiPropertyOptional({
    example: { accent: '#35d39a', background: '#0b1110' },
    description: 'Произвольная палитра клиента; сохраняется как JSONB без изменений',
  })
  @IsOptional()
  @IsObject()
  colors?: Record<string, unknown>;
}

