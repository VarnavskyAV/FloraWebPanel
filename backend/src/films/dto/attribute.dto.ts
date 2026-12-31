import { ApiProperty } from '@nestjs/swagger';
import { Allow } from 'class-validator';

export class SetAttributeDto {
  @ApiProperty({
    description: 'Любое JSON-значение (объект, массив, строка, число, boolean или null)',
    example: { source: 'editorial', score: 9.5 },
  })
  @Allow()
  value: unknown;
}

