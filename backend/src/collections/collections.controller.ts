import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CollectionsService } from './collections.service';

@ApiTags('collections')
@Controller('collections')
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  @ApiOperation({ summary: 'Публичные подборки (заблокированные фильмы исключены)' })
  list() {
    return this.collections.listPublic();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Публичная подборка по id' })
  findOne(@Param('id') id: string) {
    return this.collections.findPublic(id);
  }
}

