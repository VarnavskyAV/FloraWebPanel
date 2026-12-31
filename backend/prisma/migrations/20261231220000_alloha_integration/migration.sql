-- CreateEnum
CREATE TYPE "AllohaQueueStatus" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "alloha_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "token" VARCHAR(255),
    "auto_enabled" BOOLEAN NOT NULL DEFAULT false,
    "auto_interval_minutes" INTEGER NOT NULL DEFAULT 1,
    "auto_pages_per_run" INTEGER NOT NULL DEFAULT 5,
    "auto_delay_ms" INTEGER NOT NULL DEFAULT 500,
    "auto_max_attempts" INTEGER NOT NULL DEFAULT 3,
    "auto_list" VARCHAR(16) NOT NULL DEFAULT 'movie',
    "auto_next_page" INTEGER NOT NULL DEFAULT 1,
    "last_auto_run_at" TIMESTAMPTZ(3),
    "auto_stopped_reason" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alloha_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alloha_page_jobs" (
    "id" UUID NOT NULL,
    "list_type" VARCHAR(16) NOT NULL,
    "page" INTEGER NOT NULL,
    "status" "AllohaQueueStatus" NOT NULL DEFAULT 'PENDING',
    "auto_generated" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "requested_by" UUID,
    "fetched_count" INTEGER NOT NULL DEFAULT 0,
    "created_count" INTEGER NOT NULL DEFAULT 0,
    "updated_count" INTEGER NOT NULL DEFAULT 0,
    "unchanged_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "skipped_count" INTEGER NOT NULL DEFAULT 0,
    "next_page" INTEGER,
    "prev_page" INTEGER,
    "end_of_list" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alloha_page_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alloha_page_jobs_status_next_attempt_at_idx" ON "alloha_page_jobs"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "alloha_page_jobs_created_at_idx" ON "alloha_page_jobs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "alloha_page_jobs_list_type_page_key" ON "alloha_page_jobs"("list_type", "page");

-- AddForeignKey
ALTER TABLE "alloha_page_jobs" ADD CONSTRAINT "alloha_page_jobs_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
