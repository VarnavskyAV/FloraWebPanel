#!/usr/bin/env bash
# Первичный выпуск сертификата Let's Encrypt для api.dispatcherio.ru.
# Запускать на сервере из корня репозитория: sudo -E bash infra/scripts/bootstrap-ssl.sh
#
# Почему нужен self-signed сертификат: Nginx-конфиг всегда слушает 443 и ссылается на
# /etc/letsencrypt/live/api.dispatcherio.ru/*. С «заглушкой» стек поднимается, Nginx
# отдаёт ACME-челлендж на 80-м порту, после чего Certbot заменяет её боевым сертификатом.
set -euo pipefail

cd "$(dirname "$0")/../.."
REPO_DIR="$(pwd)"

DOMAIN="${DOMAIN:-api.dispatcherio.ru}"
CERTBOT_DIR="${CERTBOT_DIR:-/etc/letsencrypt}"
CERT_DIR="${CERTBOT_DIR}/live/${DOMAIN}"
ARCHIVE_DIR="${CERTBOT_DIR}/archive/${DOMAIN}"
RENEWAL_CONF="${CERTBOT_DIR}/renewal/${DOMAIN}.conf"
WEBROOT="${CERTBOT_WEBROOT:-./certbot/www}"
EMAIL="${LETSENCRYPT_EMAIL:-}"

if ! command -v docker >/dev/null 2>&1; then
  echo "docker не найден. Установите Docker Engine + Compose v2." >&2
  exit 1
fi
if ! command -v certbot >/dev/null 2>&1; then
  echo "certbot не найден. Установите: apt-get update && apt-get install -y certbot" >&2
  exit 1
fi
if [ ! -f .env ]; then
  echo ".env не найден. Скопируйте .env.example в .env и заполните значения." >&2
  exit 1
fi
if [ -z "$EMAIL" ]; then
  # .env содержит LETSENCRYPT_EMAIL; читаем только его, не «source»-я весь файл.
  EMAIL="$(grep -E '^LETSENCRYPT_EMAIL=' .env | tail -n1 | cut -d= -f2- || true)"
fi
if [ -z "$EMAIL" ]; then
  echo "Укажите LETSENCRYPT_EMAIL в .env или переменной окружения." >&2
  exit 1
fi

# Webroot должен быть абсолютным — Certbot не любит относительные пути.
mkdir -p "$WEBROOT"
WEBROOT="$(cd "$WEBROOT" && pwd)"

mkdir -p "$CERT_DIR"

# Проверяем, есть ли уже боевой сертификат от Let's Encrypt.
is_real_cert() {
  local f="$1"
  [ -f "$f" ] || return 1
  openssl x509 -in "$f" -noout -issuer 2>/dev/null | grep -qi "Let's Encrypt"
}

if is_real_cert "${CERT_DIR}/fullchain.pem"; then
  echo "[ssl] боевой сертификат Let's Encrypt уже установлен, пропускаю выпуск."
else
  # Если лежит заглушка или пустой каталог — чистим, иначе Certbot упадёт с
  # "live directory exists for ...".
  if [ -d "$CERT_DIR" ] || [ -d "$ARCHIVE_DIR" ] || [ -f "$RENEWAL_CONF" ]; then
    echo "[ssl] удаляю старые остатки сертификата (заглушку)..."
    rm -rf "$CERT_DIR" "$ARCHIVE_DIR" "$RENEWAL_CONF"
  fi

  echo "[ssl] создаю временный self-signed сертификат для ${DOMAIN}..."
  mkdir -p "$CERT_DIR"
  openssl req -x509 -nodes -newkey rsa:2048 -days 2 \
    -keyout "${CERT_DIR}/privkey.pem" \
    -out "${CERT_DIR}/fullchain.pem" \
    -subj "/CN=${DOMAIN}" >/dev/null 2>&1

  echo "[ssl] собираю и запускаю стек..."
  docker compose up -d --build

  # Даём Nginx пару секунд подняться и начать отдавать 80-й порт.
  sleep 3

  echo "[ssl] запрашиваю сертификат Let's Encrypt (webroot)..."
  certbot certonly --webroot -w "$WEBROOT" -d "$DOMAIN" \
    --cert-name "$DOMAIN" \
    --email "$EMAIL" --agree-tos --no-eff-email \
    --non-interactive --expand
fi

# Убеждаемся, что сертификат действительно боевой.
if ! is_real_cert "${CERT_DIR}/fullchain.pem"; then
  echo "[ssl] ВНИМАНИЕ: сертификат не от Let's Encrypt. Проверьте вывод certbot выше." >&2
  exit 1
fi

echo "[ssl] перечитываю конфигурацию Nginx..."
docker compose exec -T nginx nginx -s reload

# Deploy-hook для продления сертификата (certbot renew запускается системным таймером).
HOOK_DIR="${CERTBOT_DIR}/renewal-hooks/deploy"
if mkdir -p "$HOOK_DIR" 2>/dev/null; then
  cat > "${HOOK_DIR}/flora-nginx-reload.sh" <<EOF
#!/bin/sh
set -e
cd "${REPO_DIR}"
docker compose exec -T nginx nginx -s reload
EOF
  chmod +x "${HOOK_DIR}/flora-nginx-reload.sh"
  echo "[ssl] установлен deploy-hook: ${HOOK_DIR}/flora-nginx-reload.sh"
else
  echo "[ssl] не удалось создать deploy-hook в ${HOOK_DIR} (пропускаю)." >&2
fi

echo "[ssl] готово. Проверьте:"
echo "  curl -I https://${DOMAIN}/admin/"
echo "  curl -u docs:<DOCS_BASIC_PASSWORD> -I https://${DOMAIN}/api/docs"