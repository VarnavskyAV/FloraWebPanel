const toInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const parseTrustProxy = (value: string | undefined): boolean | number | string => {
  if (!value) return 'loopback';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
};

export default () => {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const accessSecret = process.env.JWT_ACCESS_SECRET ?? 'dev-only-insecure-access-secret-change-me';

  // Fail fast: production never starts with the development secret.
  if (isProduction && (accessSecret === 'dev-only-insecure-access-secret-change-me' || accessSecret.length < 32)) {
    throw new Error('JWT_ACCESS_SECRET must be set to a unique value of at least 32 characters in production');
  }

  return {
    nodeEnv,
    isProduction,
    port: toInt(process.env.PORT, 3000),
    app: {
      publicUrl: (process.env.APP_PUBLIC_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
      corsOrigins: parseList(process.env.CORS_ORIGINS),
      trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
      bodyLimit: process.env.JSON_BODY_LIMIT ?? '12mb',
    },
    jwt: {
      accessSecret,
      accessTtlSeconds: toInt(process.env.JWT_ACCESS_TTL_SECONDS, 900),
      refreshTtlDays: toInt(process.env.JWT_REFRESH_TTL_DAYS, 60),
      issuer: 'flora-api',
    },
    redis: {
      url: process.env.REDIS_URL ?? '',
    },
    storage: {
      endpoint: process.env.MINIO_ENDPOINT ?? 'localhost',
      port: toInt(process.env.MINIO_PORT, 9000),
      useSsl: process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ROOT_USER ?? '',
      secretKey: process.env.MINIO_ROOT_PASSWORD ?? '',
      publicBucket: process.env.MINIO_PUBLIC_BUCKET ?? 'flora-public',
      backupBucket: process.env.MINIO_BACKUP_BUCKET ?? 'flora-backups',
      publicBaseUrl: (process.env.PUBLIC_STORAGE_BASE_URL ?? 'http://localhost/storage/flora-public').replace(/\/+$/, ''),
      uploadMaxBytes: toInt(process.env.UPLOAD_MAX_BYTES, 5 * 1024 * 1024),
      backupRetentionDays: toInt(process.env.BACKUP_RETENTION_DAYS, 30),
    },
    link: {
      codeTtlSeconds: toInt(process.env.LINK_CODE_TTL_SECONDS, 300),
    },
    film: {
      sourceVersion: process.env.FILM_SOURCE_VERSION ?? 'kinopoiskapiunofficial.tech/v2.2',
      importMaxItems: toInt(process.env.IMPORT_MAX_ITEMS, 500),
      kinopoiskApiToken: process.env.KINOPOISK_API_TOKEN ?? '',
      kinopoiskApiBaseUrl: (process.env.KINOPOISK_API_BASE_URL ?? 'https://kinopoiskapiunofficial.tech').replace(/\/+$/, ''),
      kinopoiskApiTimeoutMs: toInt(process.env.KINOPOISK_API_TIMEOUT_MS, 10_000),
    },
    alloha: {
      // Токен хранится в БД (alloha_settings) и вводится в админке.
      baseUrl: (process.env.ALLOHA_API_BASE_URL ?? 'https://api.alloha.tv').replace(/\/+$/, ''),
      timeoutMs: toInt(process.env.ALLOHA_API_TIMEOUT_MS, 10_000),
    },
    imageProxy: {
      // Публичный origin, который подставляется вместо kinopoiskapiunofficial.tech / avatars.mds.yandex.net.
      // Админ может переопределить его в kinopoisk_settings.image_proxy_base_url.
      baseUrl: (process.env.IMAGE_PROXY_BASE_URL ?? process.env.APP_PUBLIC_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
      maxBytes: toInt(process.env.IMAGE_PROXY_MAX_BYTES, 15 * 1024 * 1024),
      timeoutMs: toInt(process.env.IMAGE_PROXY_TIMEOUT_MS, 8000),
    },
    docs: {
      enabled: process.env.DOCS_ENABLED === 'true',
      user: process.env.DOCS_BASIC_USER ?? '',
      password: process.env.DOCS_BASIC_PASSWORD ?? '',
    },
  };
};
