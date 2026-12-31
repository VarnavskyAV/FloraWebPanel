import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { Server, ServerOptions } from 'socket.io';

/**
 * Socket.IO Redis adapter — позволяет позже запустить несколько инстансов backend
 * без изменения кода. На одном сервере это также страховка на время рестартов.
 */
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private readonly adapterLogger = new Logger(RedisIoAdapter.name);

  constructor(
    app: INestApplicationContext,
    private readonly redisUrl: string,
  ) {
    super(app);
  }

  async connectToRedis(): Promise<boolean> {
    if (!this.redisUrl) return false;
    try {
      const options = {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 4000,
        retryStrategy: () => null,
      };
      this.pubClient = new Redis(this.redisUrl, options);
      this.subClient = this.pubClient.duplicate();
      this.pubClient.on('error', () => undefined);
      this.subClient.on('error', () => undefined);
      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
      this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
      return true;
    } catch (error) {
      this.adapterLogger.warn(
        `Redis adapter unavailable, falling back to in-memory adapter: ${(error as Error).message}`,
      );
      this.pubClient?.disconnect();
      this.subClient?.disconnect();
      this.pubClient = null;
      this.subClient = null;
      return false;
    }
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor as never);
    }
    return server;
  }
}
