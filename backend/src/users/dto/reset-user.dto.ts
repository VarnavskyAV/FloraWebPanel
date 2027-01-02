import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class ResetUserDto {
  @ApiProperty({ enum: ['RESET'], example: 'RESET', description: 'Защита от случайной очистки' })
  @IsIn(['RESET'])
  confirm: 'RESET';
}
