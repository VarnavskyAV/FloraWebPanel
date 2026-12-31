-- CreateEnum
CREATE TYPE "FilmSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "film_submissions" (
    "id" UUID NOT NULL,
    "kinopoisk_id" BIGINT,
    "payload" JSONB,
    "note" TEXT,
    "status" "FilmSubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "submitted_by" UUID,
    "reviewed_by" UUID,
    "review_comment" TEXT,
    "film_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "film_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "film_submissions_status_created_at_idx" ON "film_submissions"("status", "created_at");

-- CreateIndex
CREATE INDEX "film_submissions_submitted_by_created_at_idx" ON "film_submissions"("submitted_by", "created_at");

-- CreateIndex
CREATE INDEX "film_submissions_kinopoisk_id_idx" ON "film_submissions"("kinopoisk_id");

-- AddForeignKey
ALTER TABLE "film_submissions" ADD CONSTRAINT "film_submissions_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_submissions" ADD CONSTRAINT "film_submissions_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "film_submissions" ADD CONSTRAINT "film_submissions_film_id_fkey" FOREIGN KEY ("film_id") REFERENCES "films"("id") ON DELETE SET NULL ON UPDATE CASCADE;

