import { Controller, Get, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';

@ApiTags('admin: system')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('admin', 'moderator')
@Controller('admin/system')
export class AdminSystemController {
  constructor(private readonly config: ConfigService) {}

  @Get('info')
  @ApiOperation({ summary: 'Безопасная информация о конфигурации сервера (без секретов)' })
  info() {
    const publicUrl = this.config.getOrThrow<string>('app.publicUrl');
    const docsEnabled = this.config.getOrThrow<boolean>('docs.enabled');
    const docsProtected =
      this.config.getOrThrow<boolean>('isProduction') &&
      Boolean(this.config.get<string>('docs.user')) &&
      Boolean(this.config.get<string>('docs.password'));
    return {
      version: '1.0.0',
      environment: this.config.getOrThrow<string>('nodeEnv'),
      serverTime: new Date().toISOString(),
      publicUrl,
      apiBaseUrl: `${publicUrl}/api/v1`,
      adminUrl: `${publicUrl}/admin/`,
      docs: {
        enabled: docsEnabled,
        url: `${publicUrl}/api/docs`,
        basicAuth: docsProtected,
      },
      links: {
        minioPublicBucket: this.config.getOrThrow<string>('storage.publicBucket'),
        publicStorageBaseUrl: this.config.getOrThrow<string>('storage.publicBaseUrl'),
        backupBucket: this.config.getOrThrow<string>('storage.backupBucket'),
      },
      limits: {
        uploadMaxBytes: this.config.getOrThrow<number>('storage.uploadMaxBytes'),
        importMaxItems: this.config.getOrThrow<number>('film.importMaxItems'),
        eventMaxBatch: 500,
      },
      filmSourceVersion: this.config.getOrThrow<string>('film.sourceVersion'),
    };
  }
}

