import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'node:crypto';
import { json, urlencoded, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { requestLogger } from './common/request-logger';
import { RedisIoAdapter } from './realtime/redis-io.adapter';

// BigInt из PostgreSQL (kinopoiskId, filmId, ...) не сериализуется стандартным JSON.
// Все DTO уже приводят id к числу/строке, это — страховка для будущих эндпоинтов.
if (!(BigInt.prototype as unknown as { toJSON?: unknown }).toJSON) {
  Object.defineProperty(BigInt.prototype, 'toJSON', {
    configurable: true,
    value: function (this: bigint): number | string {
      const asNumber = Number(this);
      return Number.isSafeInteger(asNumber) ? asNumber : this.toString();
    },
  });
}

const safeEqual = (left: string, right: string): boolean => {
  const a = createHash('sha256').update(left).digest();
  const b = createHash('sha256').update(right).digest();
  return timingSafeEqual(a, b);
};

/** Basic Auth только для путей Swagger UI; возвращает null, если запрос не к документации. */
const docsBasicAuth =
  (user: string, password: string) =>
  (req: Request, res: Response, next: NextFunction): void => {
    if (!req.path.startsWith('/api/docs')) return next();
    const expected = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
    const actual = req.headers.authorization ?? '';
    if (safeEqual(actual, expected)) return next();
    res.setHeader('WWW-Authenticate', 'Basic realm="Flora API documentation", charset="UTF-8"');
    res.status(401).send('Authentication required');
  };

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const config = app.get(ConfigService);

  // Лимит тела: JSON-профиль и батч фильмов могут быть существенно больше стандартных 100 КБ.
  const bodyLimit = config.getOrThrow<string>('app.bodyLimit');
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ extended: true, limit: bodyLimit }));

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(requestLogger);

  const corsOrigins = config.getOrThrow<string[]>('app.corsOrigins');
  if (corsOrigins.length > 0) {
    app.enableCors({
      origin: corsOrigins.includes('*') ? true : corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Source-Version'],
    });
  }

  const expressInstance = app.getHttpAdapter().getInstance();
  expressInstance.set('trust proxy', config.getOrThrow<boolean | number | string>('app.trustProxy'));

  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      stopAtFirstError: false,
    }),
  );

  // Swagger UI: /api/docs (вне /api/v1). В production закрыт Basic Auth.
  const docsEnabled = config.getOrThrow<boolean>('docs.enabled');
  const isProduction = config.getOrThrow<boolean>('isProduction');
  const docsUser = config.getOrThrow<string>('docs.user');
  const docsPassword = config.getOrThrow<string>('docs.password');
  if (docsEnabled) {
    let allowDocs = true;
    if (isProduction) {
      if (!docsUser || !docsPassword) {
        allowDocs = false;
        logger.warn('Swagger UI disabled in production: DOCS_BASIC_USER/DOCS_BASIC_PASSWORD are not set');
      } else {
        app.use(docsBasicAuth(docsUser, docsPassword));
      }
    }

    if (allowDocs) {
      const swaggerConfig = new DocumentBuilder()
        .setTitle('Flora API')
        .setDescription(
          'API для Android TV/телефона и веб-панели администратора. ' +
            'Аутентификация: JWT access + rotating refresh (Bearer).',
        )
        .setVersion('1.0')
        .addBearerAuth(
          { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          'bearer',
        )
        .addTag('auth', 'Регистрация, вход, refresh, профиль')
        .addTag('link', 'Сопряжение ТВ ↔ телефон')
        .addTag('sync', 'Импорт и экспорт flora.profile v2')
        .addTag('films', 'Каталог фильмов')
        .addTag('collections', 'Подборки')
        .addTag('admin: films', 'Администрирование фильмов')
        .addTag('admin: metrics', 'Метрики и аналитика')
        .addTag('admin: kinopoisk', 'Загрузка из Kinopoisk: ручной режим, очередь и авто-настройки')
        .addTag('admin: alloha', 'Загрузка из Alloha: токен, ручной и постраничный парсинг, авто-режим')
        .addTag('images', 'Прокси изображений Kinopoisk через собственный домен')
        .addTag('film-submissions', 'Пользовательские заявки на фильмы (с модерацией)')
        .addTag('admin: film submissions', 'Модерация пользовательских заявок на фильмы')
        .build();

      const document = SwaggerModule.createDocument(app, swaggerConfig, {
        operationIdFactory: (controllerKey: string, methodKey: string) =>
          `${controllerKey}_${methodKey}`.replace(/[^A-Za-z0-9_]/g, '_'),
      });
      SwaggerModule.setup('api/docs', app, document, {
        customSiteTitle: 'Flora API Docs',
        jsonDocumentUrl: 'api/docs-json',
        yamlDocumentUrl: 'api/docs-yaml',
        swaggerOptions: { persistAuthorization: true },
      });
      logger.log(`Swagger UI: ${config.getOrThrow<string>('app.publicUrl')}/api/docs`);
    }
  }

  // Socket.IO Redis adapter (необязателен: при недоступном Redis остаётся in-memory adapter).
  const redisUrl = config.get<string>('redis.url');
  if (redisUrl) {
    const adapter = new RedisIoAdapter(app, redisUrl);
    const connected = await adapter.connectToRedis();
    if (connected) app.useWebSocketAdapter(adapter);
    else logger.warn('Socket.IO runs with in-memory adapter (Redis is unavailable)');
  }

  app.enableShutdownHooks();
  const port = config.getOrThrow<number>('port');
  await app.listen(port, '0.0.0.0');
  logger.log(`Flora API is listening on :${port}`);
}

void bootstrap();
