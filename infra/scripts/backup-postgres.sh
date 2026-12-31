#!/usr/bin/env bash
# Бэкап PostgreSQL: pg_dump (custom format) → gzip → приватный S3-бакет MinIO.
# Запускать на сервере из любой директории. Пример cron:
#   15 3 * * * root /opt/flora/infra/scripts/backup-postgres.sh >> /var/log/flora-backup.log 2>&1
set -euo pipefail

cd "$(dirname "$0")/../.."

if [ ! -f .env ]; then
  echo "[backup] .env не найден" >&2
  exit 1
fi

TMP_FILE="$(mktemp "${TMPDIR:-/tmp}/flora-pg-XXXXXX.dump.gz")"
trap 'rm -f "$TMP_FILE"' EXIT

echo "[backup] $(date -u +%FT%TZ) pg_dump..."
# pg_dump запускается внутри контейнера postgres, поэтому пароль не покидает его окружение.
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | gzip -9 > "$TMP_FILE"

if [ ! -s "$TMP_FILE" ]; then
  echo "[backup] pg_dump вернул пустой файл — прерываю" >&2
  exit 1
fi

SIZE="$(wc -c < "$TMP_FILE" | tr -d ' ')"
echo "[backup] dump готов: ${SIZE} байт, загружаю в S3..."

# upload-backup.js читает gzip-поток со stdin, кладёт в MINIO_BACKUP_BUCKET
# (он приватный; lifecycle-правило удаляет объекты старше BACKUP_RETENTION_DAYS).
docker compose exec -T -e SKIP_MIGRATIONS=1 backend node dist/cli/upload-backup.js < "$TMP_FILE"

echo "[backup] $(date -u +%FT%TZ) готово"

