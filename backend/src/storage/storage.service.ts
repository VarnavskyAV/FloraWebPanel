import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketLifecycleConfigurationCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';

const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export const IMAGE_FOLDERS = ['posters', 'avatars', 'collections', 'misc'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly backupBucket: string;
  private readonly publicBaseUrl: string;
  private readonly maxBytes: number;
  private readonly backupRetentionDays: number;
  private readonly useSsl: boolean;
  private readonly endpoint: string;
  private readonly port: number;

  constructor(config: ConfigService) {
    this.endpoint = config.getOrThrow<string>('storage.endpoint');
    this.port = config.getOrThrow<number>('storage.port');
    this.useSsl = config.getOrThrow<boolean>('storage.useSsl');
    this.bucket = config.getOrThrow<string>('storage.publicBucket');
    this.backupBucket = config.getOrThrow<string>('storage.backupBucket');
    this.publicBaseUrl = config.getOrThrow<string>('storage.publicBaseUrl');
    this.maxBytes = config.getOrThrow<number>('storage.uploadMaxBytes');
    this.backupRetentionDays = config.getOrThrow<number>('storage.backupRetentionDays');
    this.client = new S3Client({
      region: 'us-east-1',
      endpoint: `${this.useSsl ? 'https' : 'http'}://${this.endpoint}:${this.port}`,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('storage.accessKey'),
        secretAccessKey: config.getOrThrow<string>('storage.secretKey'),
      },
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureBuckets();
    } catch (error) {
      // API должен подниматься даже при временно недоступном MinIO; upload вернёт 503.
      this.logger.warn(`MinIO bucket initialization failed: ${(error as Error).message}`);
    }
  }

  /**
   * Публичный бакет: public-read только для GetObject.
   * Приватный бэкап-бакет: без публичной policy + lifecycle-очистка старых объектов.
   */
  private async ensureBuckets(): Promise<void> {
    for (const bucket of [this.bucket, this.backupBucket]) {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
      } catch {
        try {
          await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
        } catch (error) {
          const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
          if (status !== 409) throw error;
        }
      }
    }

    const publicPolicy = {
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'PublicReadForFloraImages',
          Effect: 'Allow',
          Principal: { AWS: ['*'] },
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${this.bucket}/*`],
        },
      ],
    };
    await this.client.send(
      new PutBucketPolicyCommand({ Bucket: this.bucket, Policy: JSON.stringify(publicPolicy) }),
    );

    try {
      await this.client.send(
        new PutBucketLifecycleConfigurationCommand({
          Bucket: this.backupBucket,
          LifecycleConfiguration: {
            Rules: [
              {
                ID: 'expire-postgres-backups',
                Status: 'Enabled',
                Filter: { Prefix: 'backups/' },
                Expiration: { Days: this.backupRetentionDays },
              },
            ],
          },
        }),
      );
    } catch (error) {
      this.logger.warn(`Could not configure backup lifecycle: ${(error as Error).message}`);
    }
  }

  async uploadImage(
    file: { buffer: Buffer; mimetype: string; size: number },
    folder: ImageFolder,
  ) {
    const extension = IMAGE_TYPES[file.mimetype];
    if (!extension) {
      throw new BadRequestException('Only JPEG, PNG, WebP and GIF images are allowed');
    }
    if (!file.buffer?.length) {
      throw new BadRequestException('File is empty');
    }
    if (file.size > this.maxBytes || file.buffer.length > this.maxBytes) {
      throw new BadRequestException(`Image must not exceed ${this.maxBytes} bytes`);
    }

    const key = `${folder}/${new Date().getUTCFullYear()}/${randomUUID()}.${extension}`;
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    } catch (error) {
      this.logger.error(`Image upload failed: ${(error as Error).message}`);
      throw new ServiceUnavailableException('Object storage is unavailable');
    }

    return {
      key,
      bucket: this.bucket,
      url: `${this.publicBaseUrl}/${key}`,
      contentType: file.mimetype,
      size: file.buffer.length,
    };
  }
}
