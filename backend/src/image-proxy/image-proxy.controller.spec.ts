import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ImageProxyController } from './image-proxy.controller';
import { ImageProxyService } from './image-proxy.service';

describe('ImageProxyController — публичный маршрут прокси', () => {
  let app: INestApplication;
  const fetchImage = jest.fn();
  const cacheControl = jest.fn().mockReturnValue('public, max-age=2592000, immutable');

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ImageProxyController],
      providers: [
        {
          provide: ImageProxyService,
          useValue: { fetchImage, cacheControl },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    fetchImage.mockReset();
    fetchImage.mockResolvedValue({
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      contentType: 'image/jpeg',
      sourceUrl: 'https://kinopoiskapiunofficial.tech/images/posters/kp/666.jpg',
    });
  });

  it('GET /api/v1/images/posters/kp/666.jpg отдаёт картинку с кеш-заголовками', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/images/posters/kp/666.jpg')
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect(response.headers['content-type']).toMatch(/^image\/jpeg/);
    expect(response.headers['cache-control']).toBe('public, max-age=2592000, immutable');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(response.headers.vary).toContain('Accept');
    expect(Buffer.isBuffer(response.body)).toBe(true);
    expect((response.body as Buffer).equals(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))).toBe(true);
    expect(fetchImage).toHaveBeenCalledTimes(1);
    expect(fetchImage.mock.calls[0][0]).toEqual(['posters', 'kp', '666.jpg']);
  });

  it('прямой путь get-kinopoisk-image тоже маршрутизируется в прокси', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/images/get-kinopoisk-image/1600647/uuid/600x900')
      .expect(200);
    expect(fetchImage.mock.calls[0][0]).toEqual([
      'get-kinopoisk-image',
      '1600647',
      'uuid',
      '600x900',
    ]);
  });

  it('HEAD возвращает заголовки без тела', async () => {
    const response = await request(app.getHttpServer())
      .head('/api/v1/images/posters/kp/666.jpg')
      .expect(200);
    expect(response.headers['content-type']).toMatch(/^image\/jpeg/);
    expect(response.text ?? '').toBe('');
  });
});

