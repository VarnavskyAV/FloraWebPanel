-- CreateEnum
CREATE TYPE "KinopoiskQueueStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "kinopoisk_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "auto_enabled" BOOLEAN NOT NULL DEFAULT false,
    "auto_interval_minutes" INTEGER NOT NULL DEFAULT 60,
    "auto_batch_size" INTEGER NOT NULL DEFAULT 5,
    "auto_delay_ms" INTEGER NOT NULL DEFAULT 1500,
    "auto_max_attempts" INTEGER NOT NULL DEFAULT 3,
    "last_auto_run_at" TIMESTAMPTZ(3),
    "image_proxy_enabled" BOOLEAN NOT NULL DEFAULT true,
    "image_proxy_base_url" VARCHAR(512),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kinopoisk_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kinopoisk_queue" (
    "id" UUID NOT NULL,
    "kinopoisk_id" BIGINT NOT NULL,
    "status" "KinopoiskQueueStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "film_id" UUID,
    "requested_by" UUID,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kinopoisk_queue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kinopoisk_queue_kinopoisk_id_key" ON "kinopoisk_queue"("kinopoisk_id");

-- CreateIndex
CREATE INDEX "kinopoisk_queue_status_next_attempt_at_idx" ON "kinopoisk_queue"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "kinopoisk_queue_created_at_idx" ON "kinopoisk_queue"("created_at");

-- AddForeignKey
ALTER TABLE "kinopoisk_queue" ADD CONSTRAINT "kinopoisk_queue_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kinopoisk_queue" ADD CONSTRAINT "kinopoisk_queue_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

