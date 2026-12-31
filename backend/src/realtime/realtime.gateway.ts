import { Logger, UsePipes, ValidationPipe } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';

export type RealtimeEvent =
  | 'resume.updated'
  | 'favorite.updated'
  | 'settings.updated';

const userRoom = (userId: string): string => `user:${userId}`;

@WebSocketGateway({
  path: '/api/v1/ws',
  cors: { origin: true },
  transports: ['websocket', 'polling'],
})
@UsePipes(new ValidationPipe({ whitelist: true }))
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(private readonly auth: AuthService) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token) throw new Error('missing token');
      const user = await this.auth.validateAccessToken(token);
      client.data.userId = user.id;
      client.data.deviceId =
        typeof client.handshake.auth?.deviceId === 'string'
          ? client.handshake.auth.deviceId.slice(0, 128)
          : null;
      await client.join(userRoom(user.id));
      client.emit('connected', { userId: user.id, room: userRoom(user.id) });
    } catch {
      // Не раскрываем детали аутентификации сокета.
      client.emit('unauthorized', { message: 'Invalid access token' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  /** Отправка события во все устройства пользователя. */
  emitToUser(userId: string, event: RealtimeEvent, payload: unknown): void {
    this.server?.to(userRoom(userId)).emit(event, payload);
  }

  /** При блокировке/удалении аккаунта закрываем все его сокеты. */
  disconnectUser(userId: string): void {
    try {
      this.server?.in(userRoom(userId)).disconnectSockets(true);
    } catch {
      // ignore
    }
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) return authToken;

    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
      return header.slice(7).trim() || null;
    }
    return null;
  }
}

