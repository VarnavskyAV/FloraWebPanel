-- Admin-only поправки к отображаемым счётчикам активности.
ALTER TABLE "users" ADD COLUMN "admin_activity_offsets" JSONB;

-- Версия сессий: увеличивается при очистке данных, чтобы отозвать уже выданные access-токены.
ALTER TABLE "users" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;
