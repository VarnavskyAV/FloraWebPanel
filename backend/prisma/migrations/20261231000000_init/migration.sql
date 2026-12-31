-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'MODERATOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'BLOCKED');

-- CreateEnum
CREATE TYPE "DeviceType" AS ENUM ('TV', 'PHONE', 'WEB');

-- CreateEnum
CREATE TYPE "LinkCodeStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CONSUMED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FilmSource" AS ENUM ('KINOPOISK', 'MANUAL', 'MIXED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "nickname" VARCHAR(100) NOT NULL,
    "avatar_uri" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "block_reason" VARCHAR(500),
    "profile_id" VARCHAR(128),
    "profile_created_at" TIMESTAMPTZ(3),
    "profile_last_login_at" TIMESTAMPTZ(3),
    "search_history" JSONB,
    "onboarding" JSONB,
    "update_preferences" JSONB,
    "flora_profile_raw" JSONB,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "family_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_id" UUID,
    "ip_address" VARCHAR(64),
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "name" VARCHAR(100) NOT NULL,
    "type" "DeviceType" NOT NULL DEFAULT 'TV',
    "fingerprint" VARCHAR(255),
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_link_codes" (
    "id" UUID NOT NULL,
    "code" CHAR(6) NOT NULL,
    "device_id" UUID NOT NULL,
    "status" "LinkCodeStatus" NOT NULL DEFAULT 'PENDING',
    "user_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "confirmed_at" TIMESTAMPTZ(3),
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_link_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions_log" (
    "id" UUID NOT NULL,
    "session_id" VARCHAR(128) NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_events" (
    "id" UUID NOT NULL,
    "event_id" VARCHAR(128) NOT NULL,
    "user_id" UUID NOT NULL,
    "device_id" UUID,
    "type" VARCHAR(64) NOT NULL,
    "film_id" BIGINT,
    "metadata" JSONB,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favorites" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "film_id" BIGINT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "poster_url" TEXT,
    "type" VARCHAR(64),
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_favorite" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "watch_history" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "film_id" BIGINT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "poster_url" TEXT,
    "progress_seconds" INTEGER NOT NULL DEFAULT 0,
    "total_duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "status" VARCHAR(32) NOT NULL DEFAULT 'watching',
    "type" VARCHAR(64),
    "last_watched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "watch_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resume_points" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "movie_id" BIGINT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "season_index" INTEGER NOT NULL DEFAULT 0,
    "episode_index" INTEGER NOT NULL DEFAULT 0,
    "position_ms" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "translation" VARCHAR(128),
    "is_finished" BOOLEAN NOT NULL DEFAULT false,
    "was_playing" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resume_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_settings" (
    "user_id" UUID NOT NULL,
    "language" VARCHAR(16) NOT NULL DEFAULT 'ru',
    "theme" VARCHAR(32) NOT NULL DEFAULT 'system',
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "user_appearance" (
    "user_id" UUID NOT NULL,
    "theme_mode" VARCHAR(32) NOT NULL DEFAULT 'system',
    "colors" JSONB,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_appearance_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "films" (
    "id" UUID NOT NULL,
    "kinopoisk_id" BIGINT NOT NULL,
    "kinopoisk_hd_id" VARCHAR(128),
    "imdb_id" VARCHAR(64),
    "name_ru" TEXT,
    "name_en" TEXT,
    "name_original" TEXT,
    "type" VARCHAR(64),
    "year" INTEGER,
    "start_year" INTEGER,
    "end_year" INTEGER,
    "film_length" INTEGER,
    "slogan" TEXT,
    "description" TEXT,
    "short_description" TEXT,
    "editor_annotation" TEXT,
    "rating_kinopoisk" DOUBLE PRECISION,
    "rating_kinopoisk_votes" INTEGER,
    "rating_imdb" DOUBLE PRECISION,
    "rating_imdb_votes" INTEGER,
    "rating_film_critics" DOUBLE PRECISION,
    "rating_age_limits" VARCHAR(32),
    "rating_mpaa" VARCHAR(32),
    "poster_url" TEXT,
    "poster_url_preview" TEXT,
    "cover_url" TEXT,
    "logo_url" TEXT,
    "web_url" TEXT,
    "serial" BOOLEAN,
    "short_film" BOOLEAN,
    "completed" BOOLEAN,
    "has_imax" BOOLEAN,
    "has_3d" BOOLEAN,
    "is_blocked" BOOLEAN NOT NULL DEFAULT false,
    "blocked_reason" VARCHAR(500),
    "source" "FilmSource" NOT NULL DEFAULT 'KINOPOISK',
    "source_version" VARCHAR(128),
    "last_sync_at" TIMESTAMPTZ(3),
    "raw_json" JSONB,
    "field_overrides" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "films_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "film_countries" (
    "film_id" UUID NOT NULL,
    "country" VARCHAR(160) NOT NULL,

    CONSTRAINT "film_countries_pkey" PRIMARY KEY ("film_id","country")
);

-- CreateTable
CREATE TABLE "film_genres" (
    "film_id" UUID NOT NULL,
    "genre" VARCHAR(160) NOT NULL,

    CONSTRAINT "film_genres_pkey" PRIMARY KEY ("film_id","genre")
);

-- CreateTable
CREATE TABLE "film_attributes" (
    "id" UUID NOT NULL,
    "film_id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "value" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "film_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "film_resources" (
    "id" UUID NOT NULL,
    "film_id" UUID NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "resource_type" VARCHAR(32) NOT NULL,
    "title" TEXT,
    "url" TEXT NOT NULL,
    "language" VARCHAR(32),
    "quality" VARCHAR(32),
    "is_official" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "metadata" JSONB,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "film_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "film_relations" (
    "id" UUID NOT NULL,
    "film_id" UUID NOT NULL,
    "relation_type" VARCHAR(32) NOT NULL,
    "target_film_id" UUID,
    "external_url" TEXT,
    "title" TEXT,
    "description" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "metadata" JSONB,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "film_relations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "film_import_log" (
    "id" UUID NOT NULL,
    "film_id" UUID,
    "kinopoisk_id" BIGINT,
    "source_version" VARCHAR(128),
    "payload" JSONB,
    "action" VARCHAR(24) NOT NULL,
    "error" TEXT,
    "row_index" INTEGER,
    "imported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "imported_by" UUID,

    CONSTRAINT "film_import_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_items" (
    "id" UUID NOT NULL,
    "collection_id" UUID NOT NULL,
    "film_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collection_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_blocklist" (
    "id" UUID NOT NULL,
    "kinopoisk_id" BIGINT NOT NULL,
    "title" TEXT,
    "reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "content_blocklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_audit_log" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_email" VARCHAR(320),
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(64) NOT NULL,
    "entity_id" VARCHAR(128),
    "metadata" JSONB,
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metrics_daily" (
    "date" DATE NOT NULL,
    "dau" INTEGER NOT NULL,
    "wau" INTEGER NOT NULL,
    "mau" INTEGER NOT NULL,
    "sessions_started" INTEGER NOT NULL DEFAULT 0,
    "avg_session_duration_seconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "events_count" INTEGER NOT NULL DEFAULT 0,
    "new_users" INTEGER NOT NULL DEFAULT 0,
    "view_users" INTEGER NOT NULL DEFAULT 0,
    "favorite_users" INTEGER NOT NULL DEFAULT 0,
    "favorite_adds" INTEGER NOT NULL DEFAULT 0,
    "favorite_conversion_rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "topFilms" JSONB,
    "computed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metrics_daily_pkey" PRIMARY KEY ("date")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "devices_user_id_idx" ON "devices"("user_id");

-- CreateIndex
CREATE INDEX "devices_last_seen_at_idx" ON "devices"("last_seen_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "devices_user_id_fingerprint_key" ON "devices"("user_id", "fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "device_link_codes_code_key" ON "device_link_codes"("code");

-- CreateIndex
CREATE INDEX "device_link_codes_status_expires_at_idx" ON "device_link_codes"("status", "expires_at");

-- CreateIndex
CREATE INDEX "device_link_codes_device_id_idx" ON "device_link_codes"("device_id");

-- CreateIndex
CREATE INDEX "sessions_log_started_at_idx" ON "sessions_log"("started_at");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_log_user_id_session_id_key" ON "sessions_log"("user_id", "session_id");

-- CreateIndex
CREATE INDEX "activity_events_user_id_created_at_idx" ON "activity_events"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "activity_events_type_created_at_idx" ON "activity_events"("type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "activity_events_occurred_at_idx" ON "activity_events"("occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "activity_events_user_id_event_id_key" ON "activity_events"("user_id", "event_id");

-- CreateIndex
CREATE INDEX "favorites_user_id_added_at_idx" ON "favorites"("user_id", "added_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "favorites_user_id_film_id_key" ON "favorites"("user_id", "film_id");

-- CreateIndex
CREATE INDEX "watch_history_user_id_last_watched_at_idx" ON "watch_history"("user_id", "last_watched_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "watch_history_user_id_film_id_key" ON "watch_history"("user_id", "film_id");

-- CreateIndex
CREATE INDEX "resume_points_user_id_updated_at_idx" ON "resume_points"("user_id", "updated_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "resume_points_user_id_movie_id_season_index_episode_index_key" ON "resume_points"("user_id", "movie_id", "season_index", "episode_index");

-- CreateIndex
CREATE UNIQUE INDEX "films_kinopoisk_id_key" ON "films"("kinopoisk_id");

-- CreateIndex
CREATE INDEX "films_year_idx" ON "films"("year");

-- CreateIndex
CREATE INDEX "films_type_idx" ON "films"("type");

-- CreateIndex
CREATE INDEX "films_rating_kinopoisk_idx" ON "films"("rating_kinopoisk" DESC);

-- CreateIndex
CREATE INDEX "films_is_blocked_idx" ON "films"("is_blocked");

-- CreateIndex
CREATE INDEX "films_name_ru_idx" ON "films"("name_ru");

-- CreateIndex
CREATE UNIQUE INDEX "film_attributes_film_id_key_key" ON "film_attributes"("film_id", "key");

-- CreateIndex
CREATE INDEX "film_resources_film_id_is_active_priority_idx" ON "film_resources"("film_id", "is_active", "priority");

-- CreateIndex
CREATE INDEX "film_relations_film_id_priority_idx" ON "film_relations"("film_id", "priority");

-- CreateIndex
CREATE INDEX "film_relations_target_film_id_idx" ON "film_relations"("target_film_id");

-- CreateIndex
CREATE INDEX "film_import_log_imported_at_idx" ON "film_import_log"("imported_at" DESC);

-- CreateIndex
CREATE INDEX "film_import_log_kinopoisk_id_idx" ON "film_import_log"("kinopoisk_id");

-- CreateIndex
CREATE INDEX "film_import_log_film_id_idx" ON "film_import_log"("film_id");

-- CreateIndex
CREATE INDEX "collections_is_public_idx" ON "collections"("is_public");

-- CreateIndex
CREATE INDEX "collection_items_collection_id_position_idx" ON "collection_items"("collection_id", "position");

-- CreateIndex
CREATE INDEX "collection_items_film_id_idx" ON "collection_items"("film_id");

-- CreateIndex
CREATE UNIQUE INDEX "collection_items_collection_id_film_id_key" ON "collection_items"("collection_id", "film_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_blocklist_kinopoisk_id_key" ON "content_blocklist"("kinopoisk_id");

-- CreateIndex
CREATE INDEX "content_blocklist_is_active_idx" ON "content_blocklist"("is_active");

-- CreateIndex
CREATE INDEX "admin_audit_log_created_at_idx" ON "admin_audit_log"("created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_audit_log_actor_id_idx" ON "admin_audit_log"("actor_id");

-- CreateIndex
CREATE INDEX "admin_audit_log_entity_type_entity_id_idx" ON "admin_audit_log"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_link_codes" ADD CONSTRAINT "device_link_codes_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_link_codes" ADD CONSTRAINT "device_link_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions_log" ADD CONSTRAINT "sessions_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions_log" ADD CONSTRAINT "sessions_log_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watch_history" ADD CONSTRAINT "watch_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resume_points" ADD CONSTRAINT "resume_points_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_appearance" ADD CONSTRAINT "user_appearance_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_countries" ADD CONSTRAINT "film_countries_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_genres" ADD CONSTRAINT "film_genres_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_attributes" ADD CONSTRAINT "film_attributes_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_resources" ADD CONSTRAINT "film_resources_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_resources" ADD CONSTRAINT "film_resources_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_relations" ADD CONSTRAINT "film_relations_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_relations" ADD CONSTRAINT "film_relations_target_film_id_fkey" FOREIGN KEY ("target_film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_relations" ADD CONSTRAINT "film_relations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_import_log" ADD CONSTRAINT "film_import_log_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_import_log" ADD CONSTRAINT "film_import_log_imported_by_fkey" FOREIGN KEY ("imported_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_items" ADD CONSTRAINT "collection_items_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_blocklist" ADD CONSTRAINT "content_blocklist_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Flora custom: GIN-индекс по raw_json для произвольных запросов/аудита.
CREATE INDEX "films_raw_json_gin_idx" ON "films" USING GIN ("raw_json");

-- Flora custom: связь обязана иметь либо target_film_id, либо external_url.
ALTER TABLE "film_relations" ADD CONSTRAINT "film_relations_target_or_external_check" CHECK ("target_film_id" IS NOT NULL OR "external_url" IS NOT NULL);
