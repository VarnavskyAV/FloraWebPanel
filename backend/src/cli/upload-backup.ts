import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { loadEnvIfMissing } from './cli-env';

const bufferFromStdin = async (): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks);
};

const main = async (): Promise<void> => {
  loadEnvIfMissing(['DATABASE_URL']);
  const body = await bufferFromStdin();
  if (body.length === 0) {
    console.error('No backup data on stdin.');
    process.exitCode = 1;
    return;
  }

  const endpoint = process.env.MINIO_ENDPOINT ?? 'minio';
  const port = process.env.MINIO_PORT ?? '9000';
  const useSsl = process.env.MINIO_USE_SSL === 'true';
  const bucket = process.env.MINIO_BACKUP_BUCKET ?? 'flora-backups';
  const accessKeyId = process.env.MINIO_ROOT_USER;
  const secretAccessKey = process.env.MINIO_ROOT_PASSWORD;
  if (!accessKeyId || !secretAccessKey) {
    console.error('MINIO_ROOT_USER / MINIO_ROOT_PASSWORD are required.');
    process.exitCode = 1;
    return;
  }

  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const keyArgIndex = process.argv.indexOf('--key');
  const key =
    keyArgIndex >= 0 && process.argv[keyArgIndex + 1]
      ? process.argv[keyArgIndex + 1]
      : `backups/postgres/flora-${stamp}.dump.gz`;

  const client = new S3Client({
    region: 'us-east-1',
    endpoint: `${useSsl ? 'https' : 'http'}://${endpoint}:${port}`,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: 'application/gzip',
        Metadata: { 'flora-backup-created-at': now.toISOString() },
      }),
    );
    // stdout читает cron-лог; секретов здесь нет.
    console.log(JSON.stringify({ uploaded: true, bucket, key, bytes: body.length }));
  } catch (error) {
    console.error(`Backup upload failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
};

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

