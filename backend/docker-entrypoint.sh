#!/bin/sh
set -e

# Одноразовые команды (create-admin, upload-backup, ...) не должны каждый раз гонять миграции.
if [ "${SKIP_MIGRATIONS:-0}" != "1" ]; then
  echo "[entrypoint] applying database migrations..."
  ./node_modules/.bin/prisma migrate deploy
fi

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

exec node dist/main.js

