import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AllohaModule } from './alloha/alloha.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import configuration from './config/configuration';
import { CollectionsModule } from './collections/collections.module';
import { DevicesModule } from './devices/devices.module';
import { EventsModule } from './events/events.module';
import { FilmsModule } from './films/films.module';
import { HealthModule } from './health/health.module';
import { ImageProxyModule } from './image-proxy/image-proxy.module';
import { KinopoiskModule } from './kinopoisk/kinopoisk.module';
import { KinopoiskSettingsModule } from './kinopoisk/kinopoisk-settings.module';
import { LinkModule } from './link/link.module';
import { MetricsModule } from './metrics/metrics.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RedisModule } from './redis/redis.module';
import { SessionsModule } from './sessions/sessions.module';
import { StorageModule } from './storage/storage.module';
import { FilmSubmissionsModule } from './submissions/film-submissions.module';
import { SyncModule } from './sync/sync.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env', '../.env'],
      load: [configuration],
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    RedisModule,
    KinopoiskSettingsModule,
    ImageProxyModule,
    AuditModule,
    RealtimeModule,
    AuthModule,
    UsersModule,
    DevicesModule,
    LinkModule,
    EventsModule,
    SessionsModule,
    ProfileModule,
    SyncModule,
    FilmsModule,
    KinopoiskModule,
    AllohaModule,
    FilmSubmissionsModule,
    CollectionsModule,
    StorageModule,
    MetricsModule,
    AdminModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
