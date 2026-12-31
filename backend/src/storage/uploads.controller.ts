import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { CurrentUser, AuthUser } from '../common/auth-user.decorator';
import { IMAGE_FOLDERS, ImageFolder, StorageService } from './storage.service';

export class UploadImageDto {
  @IsOptional()
  @IsIn(IMAGE_FOLDERS)
  folder?: ImageFolder;
}

@ApiTags('uploads')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'))
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storage: StorageService) {}

  @Post('images')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        folder: { type: 'string', enum: [...IMAGE_FOLDERS], default: 'posters' },
      },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary: 'Загрузить изображение в MinIO; возвращает публичный URL через /storage/<bucket>/<key>',
  })
  // Лимит Multer чуть выше конфигурируемого: точная проверка UPLOAD_MAX_BYTES в сервисе.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 12 * 1024 * 1024 } }))
  upload(
    @CurrentUser() _user: AuthUser,
    @UploadedFile() file: { buffer: Buffer; mimetype: string; size: number } | undefined,
    @Body() body: UploadImageDto,
  ) {
    if (!file) throw new BadRequestException('Multipart field "file" is required');
    return this.storage.uploadImage(file, body?.folder ?? 'posters');
  }
}
