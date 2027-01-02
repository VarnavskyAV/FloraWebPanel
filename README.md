# Flora — API-first backend и веб-панель администратора

Монолитный backend для приложения просмотра фильмов (Android TV + телефон) и веб-панель администратора, которая является обычным клиентом того же API. Один сервер, один `docker compose`, PostgreSQL 16, Redis, MinIO, Nginx.

## 1. Что реализовано

| Блок | Где | Кратко |
|---|---|---|
| Аккаунты и сессии | `backend/src/auth`, `users` | Регистрация/логин, JWT access + opaque refresh с rotation и reuse detection, роли `user / moderator / admin`, блокировка аккаунта |
| Устройства | `devices`, `link` | TV / phone / web, `last_seen_at`, 6-символьное сопряжение ТВ ↔ телефон, выдача JWT ТВ |
| Синхронизация профиля | `sync` | Импорт `flora.profile v2` «как есть», экспорт и удаление профиля |
| Активность | `events`, `sessions` | Идемпотентный батч `activityEvents` по `eventId`, сессии start/end |
| Каталог фильмов | `films` | RAW `raw_json` + нормализованные поля через `FILM_FIELD_MAP` + расширения: ресурсы, связи, атрибуты; импорт, preview diff, resync, блокировка |
| Подборки | `collections` | CRUD, публичность, порядок фильмов (`position`) с drag-n-drop |
| Модерация | `audit`, `admin`, `submissions` | Аудит действий, `content_blocklist`, блокировка фильмов, заявки пользователей на фильмы |
| Интеграция Kinopoisk | `kinopoisk` | Ручная загрузка по kinopoiskId, очередь, настраиваемый авто-воркер, настройки интеграции |
| Прокси постеров | `image-proxy` | Замена `kinopoiskapiunofficial.tech` и `avatars.mds.yandex.net` на собственный домен, следование 302, дисковый кеш Nginx |
| Метрики | `metrics` | DAU/WAU/MAU, сессии, топ фильмов, конверсия в избранное, retention по когортам, `metrics_daily` + cron |
| Файлы | `storage` | Загрузка изображений в MinIO, публичный bucket через `/storage/...` |
| Панель | `admin/` | React 18 + Ant Design 5 + React Router + TanStack Query |

## 2. Точки входа

| URL | Назначение |
|---|---|
| `https://api.dispatcherio.ru/api/v1/*` | API для ТВ/телефона |
| `https://api.dispatcherio.ru/api/v1/admin/*` | Админский API (JWT, роли) |
| `https://api.dispatcherio.ru/api/v1/ws` | Socket.IO для реалтайм-синхронизации |
| `https://api.dispatcherio.ru/api/docs` | Swagger UI (Basic Auth в production) |
| `https://api.dispatcherio.ru/admin/` | Веб-панель администратора (статика) |
| `https://api.dispatcherio.ru/images/...` | Прокси постеров Kinopoisk (например, `/images/posters/kp/666.jpg`) |
| `https://api.dispatcherio.ru/get-kinopoisk-image/...` | Прокси конечных Yandex-постеров по пути из редиректа |

## 3. Архитектура

```text
                 Internet (443/80)
                        │
                 ┌──────▼──────┐
                 │    Nginx    │  TLS, /admin/, /api/, /images/, /get-kinopoisk-image/, /storage/
                 └──┬───────┬──┘
                    │       │
          /api/*    │       │  /storage/* (только GET/HEAD)
                    ▼       ▼
              ┌──────────┐ ┌───────┐
              │ backend  │ │ MinIO │  flora-public (public-read), flora-backups (private)
              │ NestJS   │ └───────┘
              └─┬──┬──┬──┘
                │  │  └──────────────┐
                ▼  ▼                 ▼
           PostgreSQL 16          Redis 7
        (Prisma: основной store) (Socket.IO adapter)
```

* Панель не имеет собственного бэкенда: все её запросы идут в `/api/v1/admin/*`.
* `films` хранит три слоя: `raw_json` (сырой JSON источника), нормализованные колонки и расширения (`film_resources`, `film_relations`, `film_attributes`).
* Backend — единственный, кто ходит во внешние `kinopoiskapiunofficial.tech` (JSON API и картинки) и `avatars.mds.yandex.net`; наружу отдаются только ссылки на `api.dispatcherio.ru`.
* Персональные `activityEvents`, `watchHistory`, `searchHistory` в админке не раскрываются: только агрегированные счётчики. Admin может скорректировать отображаемые счётчики и очистить данные пользователя без удаления аккаунта; пользователь по-прежнему может экспортировать/удалить их через `/api/v1/profile/*`.

## 4. Структура репозитория

```text
.
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma                  # модель данных Prisma
│   │   └── migrations/                         # init, kinopoisk_fetch_proxy, film_submissions
│   ├── src/
│   │   ├── main.ts                        # bootstrap, Swagger, ACL документации, WS adapter
│   │   ├── app.module.ts
│   │   ├── config/
│   │   │   ├── configuration.ts           # типизированная конфигурация из env
│   │   │   └── film-field-map.ts          # FILM_FIELD_MAP — единый источник правды для импорта
│   │   ├── common/                        # guards, pagination, парсеры, batch-валидация, логи
│   │   ├── auth/                          # JWT, refresh rotation, reuse detection, роли
│   │   ├── users/                         # admin users, profile export/delete
│   │   ├── devices/  link/                # устройства, коды сопряжения ТВ ↔ телефон
│   │   ├── sync/  events/  sessions/      # flora.profile v2, activity, sessions
│   │   ├── profile/                       # favorites, watch-history, resume-points, settings, appearance
│   │   ├── kinopoisk/                     # API-клиент, настройки, очередь, ручной fetch, авто-воркер
│   │   ├── image-proxy/                   # /api/v1/images/*, rewrite URL в ответах, SSRF-allowlist
│   │   ├── submissions/                   # заявки пользователей на фильмы + модерация
│   │   ├── films/
│   │   │   ├── films.service.ts           # публичный каталог, raw/resources/relations
│   │   │   ├── film-normalizer.ts         # soft-коэрция RAW → normalized, diffFilm()
│   │   │   ├── film-import.service.ts     # upsert, preview diff, import log, resync
│   │   │   ├── films-admin.service.ts     # ручные правки, ресурсы, связи, атрибуты, блокировка
│   │   │   └── dto/
│   │   ├── collections/                   # подборки и порядок
│   │   ├── audit/                         # admin_audit_log
│   │   ├── admin/                         # blocklist, system info
│   │   ├── realtime/                      # Socket.IO gateway + Redis adapter
│   │   ├── metrics/                       # metrics_daily, cron, overview, retention
│   │   ├── storage/                       # MinIO uploads
│   │   ├── health/
│   │   └── cli/                           # create-admin, upload-backup
│   ├── Dockerfile
│   ├── pnpm-workspace.yaml                # pnpm v11: hoisted + allowBuilds
│   └── package.json
├── admin/                                  # React-панель (Vite, статика в /admin/)
│   ├── src/
│   │   ├── api/                           # axios-клиент, refresh rotation, типы API
│   │   ├── auth/                          # AuthContext, ProtectedRoute
│   │   ├── components/                    # layout, модалки, вкладки фильма, DnD-подборки
│   │   ├── pages/                         # Login, Dashboard, Users, Devices, Films, Import, Film detail,
│   │   │                                  # Collections, Moderation, Analytics, Settings, Kinopoisk
│   │   ├── filmFields.ts                  # поля формы «Основное»
│   │   └── styles/global.css
│   └── package.json
├── nginx/
│   ├── Dockerfile                         # multi-stage: admin build → nginx
│   ├── nginx.conf
│   └── conf.d/flora.conf                  # 80→443, /api/, /api/v1/ws, /api/docs, /admin/, /images/, /get-kinopoisk-image/, /storage/
├── infra/
│   ├── scripts/bootstrap-ssl.sh           # первый выпуск Let's Encrypt + reload Nginx
│   ├── scripts/backup-postgres.sh         # pg_dump | gzip → приватный S3 bucket
│   └── cron/flora-backup                  # пример cron для бэкапа
├── docker-compose.yml
├── .env.example
└── README.md
```

## 5. Первичное развёртывание

### 5.1. Что нужно на сервере

* Ubuntu 22.04/24.04 (или другой Linux с Docker), root/sudo.
* A-запись `api.dispatcherio.ru` → IP сервера (проверить: `dig +short api.dispatcherio.ru`).
* Свободные порты 80 и 443. Если на хосте уже работает другой Nginx/Apache на 80/443 — остановите его: порты нужны контейнерному Nginx.
* Установленные пакеты: `docker` (Engine + Compose v2), `openssl`, `certbot`, `git`/`curl`.

> **Про образ MinIO.** MinIO прекратил публикацию бесплатных community-образов в Docker Hub/Quay (2025–2026), и привычный `minio/minio` больше не скачивается анонимно. Поэтому в compose по умолчанию закреплён публичный `bitnamilegacy/minio:2025.7.23-debian-12-r5` — тот же MinIO, но legacy-сборка Bitnami без обновлений ([о смене дистрибуции](https://www.chainguard.dev/docs/chainguard/containers/getting-started/web-and-data-services/minio), [теги образа](https://hub.docker.com/r/bitnamilegacy/minio/tags)). Для production рекомендуется указать собственный проверенный образ или корпоративный registry в `MINIO_IMAGE`.

```bash
# пример для Ubuntu
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 certbot openssl curl
sudo systemctl enable --now docker
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

### 5.2. Код и `.env`

Разместите проект, например, в `/opt/flora` и перейдите в него.

```bash
# если .env уже создан и содержит ваши секреты — НЕ перезаписывайте его
[ -f .env ] || cp .env.example .env
chmod 600 .env
```

Обязательно замените все `change_me_*`:

```bash
# пароли БД/Redis/MinIO — URL-safe hex
openssl rand -hex 24

# JWT_ACCESS_SECRET — длинная случайная строка (мин. 32 символа)
openssl rand -base64 48
```

Ключевые значения:

* `JWT_ACCESS_SECRET` — секрет подписи access-токенов (в production короче 32 символов приложение не стартует).
* `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ROOT_PASSWORD` — не содержат `@ : / ? #`, иначе URL подключения сломается.
* `DOCS_BASIC_USER` / `DOCS_BASIC_PASSWORD` — Basic Auth для `/api/docs` в production. Если оставить их пустыми, Swagger UI в production будет отключён.
* `LETSENCRYPT_EMAIL` — email для Let's Encrypt.
* `PUBLIC_STORAGE_BASE_URL` — публичный URL бакета, по умолчанию `https://api.dispatcherio.ru/storage/flora-public`.
* `KINOPOISK_API_TOKEN` — ключ kinopoiskapiunofficial.tech. Нужен для ручной загрузки, авто-режима, одобрения заявок «только kinopoiskId» и Resync из API. Ключ хранится только в `.env`, не в БД и не в ответах API. Реальный ключ в `.env.example` не храните: этот файл — шаблон.
* `IMAGE_PROXY_BASE_URL` — origin, который подставляется вместо адресов Kinopoisk/Yandex (по умолчанию `APP_PUBLIC_URL`, то есть `https://api.dispatcherio.ru`). Переопределяется в админке.

### 5.3. Первый выпуск TLS и запуск стека

Скрипт создаёт временный self-signed сертификат (чтобы Nginx поднялся), собирает образы, запускает стек, получает боевой сертификат через webroot и перезагружает Nginx. Certbot работает на хосте и пишет challenge в `./certbot/www`, который смонтирован в Nginx.

```bash
chmod +x infra/scripts/*.sh
sudo -E bash infra/scripts/bootstrap-ssl.sh
```

Что происходит внутри:

1. `openssl` создаёт `/etc/letsencrypt/live/api.dispatcherio.ru/{fullchain,privkey}.pem` (заглушка).
2. `docker compose up -d --build` поднимает `postgres`, `redis`, `minio`, `backend`, `nginx`; backend при старте выполняет `prisma migrate deploy`.
3. `certbot certonly --webroot` меняет заглушку на сертификат Let's Encrypt.
4. `nginx -s reload`; в `/etc/letsencrypt/renewal-hooks/deploy/` ставится hook для reload при продлении.

Проверить прогресс/ошибки в другом терминале:

```bash
docker compose ps
docker compose logs -f backend
```

### 5.4. Первый администратор

Публичной саморегистрации админов нет: `POST /auth/register` всегда создаёт `user`. Первый админ — только CLI:

```bash
docker compose exec backend node dist/cli/create-admin.js \
  --email admin@dispatcherio.ru \
  --password 'ДлинныйПарольМинимум12Символов' \
  --nickname 'Flora Admin'
```

* Пароль администратора: 12–72 байта (bcrypt).
* Если пользователь с таким email уже есть, команда ничего не меняет и завершится с ошибкой. Для повышения существующего аккаунта: добавьте `--promote` (пароль не меняется).

### 5.5. Проверка после запуска

```bash
curl -fsS https://api.dispatcherio.ru/api/v1/health
# {"status":"ok","database":"up","redis":"up",...}

curl -fsS -X POST https://api.dispatcherio.ru/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@dispatcherio.ru","password":"..."}'
```

Открыть:

* `https://api.dispatcherio.ru/admin/` — войти под созданным админом.
* `https://api.dispatcherio.ru/api/docs` — Swagger UI; запросит Basic Auth (`DOCS_BASIC_USER` / `DOCS_BASIC_PASSWORD`). В Swagger нажмите **Authorize** и вставьте access-токен, полученный из `/auth/login`.

### 5.6. Продление сертификата

`certbot` устанавливает системный таймер (`certbot.timer`). Webroot-челлендж обслуживает HTTP-сервер Nginx на 80-м порту; deploy-hook перезагружает Nginx после успешного продления.

```bash
sudo certbot renew --dry-run
systemctl list-timers | grep certbot
```

## 6. Переменные окружения

Полный список — в `.env.example`. Группы:

| Группа | Переменные |
|---|---|
| PostgreSQL | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` |
| Redis | `REDIS_PASSWORD` (URL собирается в compose как `redis://:<pass>@redis:6379`) |
| MinIO / S3 | `MINIO_IMAGE`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`, `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_PUBLIC_BUCKET`, `MINIO_BACKUP_BUCKET`, `BACKUP_RETENTION_DAYS`, `PUBLIC_STORAGE_BASE_URL`, `UPLOAD_MAX_BYTES` |
| Backend | `NODE_ENV`, `PORT`, `APP_PUBLIC_URL`, `CORS_ORIGINS`, `TRUST_PROXY`, `DATABASE_URL`, `REDIS_URL` |
| JWT | `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL_SECONDS` (900 = 15 мин), `JWT_REFRESH_TTL_DAYS` |
| Сопряжение | `LINK_CODE_TTL_SECONDS` (300 = 5 мин) |
| Импорт | `FILM_SOURCE_VERSION`, `IMPORT_MAX_ITEMS`, `JSON_BODY_LIMIT`; `KINOPOISK_API_TOKEN`, `KINOPOISK_API_BASE_URL`, `KINOPOISK_API_TIMEOUT_MS` |
| Прокси изображений | `IMAGE_PROXY_BASE_URL` (стартовый origin, дальше настраивается в админке), `IMAGE_PROXY_MAX_BYTES`, `IMAGE_PROXY_TIMEOUT_MS` |
| Swagger | `DOCS_ENABLED`, `DOCS_BASIC_USER`, `DOCS_BASIC_PASSWORD` |
| Certbot | `LETSENCRYPT_EMAIL`, `CERTBOT_DIR`, `CERTBOT_WEBROOT` |

`DATABASE_URL` и `REDIS_URL` в compose переопределяются на внутренние адреса сервисов; значения из `.env` нужны для запуска вне compose и для CLI.

## 7. Аутентификация, роли и лимиты

* Access-токен: JWT, `Authorization: Bearer <token>`, TTL 15 минут (настраивается).
* Refresh-токен: непрозрачная случайная строка; в БД хранится только её SHA-256. При `/auth/refresh` старый токен атомарно погашается и выдаётся новая пара в той же `familyId`. Повторное использование уже погашенного refresh-токена отзывает всю family (reuse detection).
* Блокировка аккаунта (`status=blocked`) отзывает refresh-токены, закрывает WebSocket-сессии и немедленно запрещает access-токены (JWT-стратегия проверяет статус в БД на каждом запросе).
* `POST /auth/logout` с `refreshToken` отзывает family, без него — все активные refresh-токены пользователя.

Роли:

| Роль | Доступ |
|---|---|
| `user` | Публичные эндпоинты, свои devices/favorites/history/resume/settings, sync/events/sessions, `/link/confirm`, `/profile/export`, `/profile` (DELETE), создание и просмотр своих `/film-submissions`. Клиенты ТВ/телефона работают под этой ролью. |
| `moderator` | Всё для `user` + `/api/v1/admin/films/*`, `/admin/collections/*`, `/admin/blocklist`, `/admin/film-submissions/*`, `/admin/kinopoisk/*`, `/admin/metrics/overview`, `/admin/system/info` |
| `admin` | Всё + `/admin/users/*`, `/admin/devices/*`, `/admin/link-codes/*`, `/admin/audit-log`, управление ролями и чужими access/refresh-токенами |

Лимиты `@nestjs/throttler` (в памяти процесса, ключ — IP):

| Маршрут | Лимит |
|---|---|
| Глобально | 120 запросов / 60 с |
| `POST /auth/login` | 10 / 60 с |
| `POST /auth/register` | 5 / 60 с |
| `POST /auth/refresh` | 30 / 60 с |
| `POST /link/request` | 10 / 60 с |
| `GET /link/status` | 90 / 60 с |
| `POST /link/confirm` | 5 / 60 с (защита от перебора кода) |
| `POST /events/batch` | 60 / 60 с |
| `POST /sessions` | 60 / 60 с |
| `POST /sync/import` | 20 / 60 с |
| `POST /admin/films/import` | 120 / 60 с (глобальный лимит) |
| `POST /admin/kinopoisk/films/:kinopoiskId/fetch` | 20 / 60 с (запросы к внешнему Kinopoisk API) |
| `POST /admin/kinopoisk/queue` | 30 / 60 с |
| `POST /film-submissions` | 10 / 60 с |

`TRUST_PROXY` (по умолчанию `loopback`) включает доверие к `X-Forwarded-For` от Nginx, иначе throttler видел бы IP Docker-шлюза. Если backend открыт напрямую — задайте `TRUST_PROXY=0`.

## 8. Ключевые эндпоинты

### 8.1. Аутентификация и пользователи

| Метод и путь | Назначение |
|---|---|
| `POST /auth/register` | `{email, password, nickname?}` → 201, `{accessToken, refreshToken, expiresIn, refreshExpiresAt, user}`; всегда роль `user` |
| `POST /auth/login` | `{email, password}` → 200, пара токенов |
| `POST /auth/refresh` | `{refreshToken}` → 200, новая пара; 401 при reuse/expiry |
| `POST /auth/logout` | Bearer; `{refreshToken?}` → `{success:true}` |
| `GET /auth/me` | Bearer → `{user}` |
| `GET /admin/users?q=&role=&status=&page=&limit=` | Bearer admin → пагинированный список; персональные события не возвращаются |
| `GET /admin/users/:id` | карточка: устройства и агрегированные счётчики |
| `PATCH /admin/users/:id` | `{nickname?, email?, avatarUri?, profileId?, lastLoginAt?, profileLastLoginAt?, profileCreatedAt?, counts?}`; `null` очищает поле. `counts` задаёт итоговые отображаемые счётчики и сохраняет admin-only поправку к фактическим данным; события и аналитика не меняются. В ответе: `counts` (с поправкой), `baseCounts` (фактические), `activityAdjusted` |
| `POST /admin/users/:id/reset` | `{confirm: 'RESET'}` → `{user, cleared}`; удаляет активность, сессии, избранное, историю, resume-точки, устройства, коды, настройки, оформление и токены; сохраняет аккаунт (email, пароль, никнейм, аватар, роль, статус). Нельзя очистить собственный аккаунт. Отзывает refresh- и access-токены, закрывает сокеты |
| `PATCH /admin/users/:id/role` | `{role}`; защита последнего активного admin |
| `PATCH /admin/users/:id/status` | `{status: 'active'\|'blocked', reason?}`; блокировка обратима |
| `GET /profile/export` | Bearer → профиль в формате `flora.profile` v2 (без пароля/токенов) |
| `DELETE /profile?confirm=DELETE` | необратимое удаление аккаунта и персональных данных (каскадно) |

### 8.2. Устройства и сопряжение

| Метод и путь | Назначение |
|---|---|
| `GET /devices` | устройства пользователя |
| `POST /devices` | `{name, type:'tv'\|'phone'\|'web', fingerprint?}`; при наличии `fingerprint` — идемпотентный heartbeat |
| `PATCH /devices/:id` | `{name?, type?}` + обновление `last_seen_at` |
| `DELETE /devices/:id` | удалить своё устройство |
| `GET /admin/devices?q=&type=&page=&limit=` | все устройства, включая непривязанные ТВ |
| `DELETE /admin/devices/:id` | удалить устройство (события/сессии сохраняются, `deviceId` обнуляется) |
| `POST /link/request` | `{deviceName?, fingerprint?}` → `{code, expiresAt, expiresInSeconds, status:'pending'}`; код 6 символов, TTL 5 минут |
| `GET /link/status?code=XXXXXX` | `pending` → `confirmed` + JWT (однократно) → `consumed`; также `expired` / `cancelled` |
| `POST /link/confirm` | Bearer; `{code}` → подтверждение с телефона |
| `GET /admin/link-codes?status=&q=&page=&limit=` | журнал кодов |
| `DELETE /admin/link-codes/:id` | отменить ещё не использованный код |

Поток ТВ: `request` → телефон `confirm` → ТВ опрашивает `status` каждые 2–3 с. Код атомарно переводится в `consumed` в той же транзакции, где выдаётся refresh-токен, поэтому два одновременных опроса не получат два JWT. После `confirmed`/`consumed`/`expired` код больше не выдаёт токены.

### 8.3. Sync, события, сессии

| Метод и путь | Назначение |
|---|---|
| `POST /sync/import` | JSON `flora.profile v2` как есть (без обёртки), Bearer. См. раздел 9 |
| `POST /events/batch` | `{events:[{eventId,type,timestamp?,metadata?}], deviceId?}`; также принимает голый массив или одно событие. 200 `{received,inserted,duplicates}` |
| `POST /sessions` | `{sessions:[{sessionId,startedAt,endedAt?,durationSeconds?,deviceId?}]}`; также массив/один объект. Upsert по `sessionId`, длительность не уменьшается |

`activityEvents` идемпотентны по `(user_id, event_id)`: используется `createMany({skipDuplicates:true})` (PostgreSQL `ON CONFLICT DO NOTHING`). `metadata.filmId` дополнительно извлекается в колонку `film_id`.

### 8.4. Пользовательский профиль

| Метод и путь | Назначение |
|---|---|
| `GET/POST /favorites`, `PATCH/DELETE /favorites/:filmId` | избранное; `filmId` — kinopoisk ID; POST идемпотентен. Изменения шлют `favorite.updated` |
| `GET/POST /watch-history`, `PATCH/DELETE /watch-history/:filmId` | история просмотров; upsert по `filmId` |
| `GET/POST /resume-points`, `PATCH/DELETE /resume-points/:id` | точки продолжения; уникальность `(userId, movieId, seasonIndex, episodeIndex)`. Изменения шлют `resume.updated` |
| `GET/PUT/PATCH/DELETE /settings` | `language`, `theme`; изменения шлют `settings.updated` |
| `GET/PUT/PATCH/DELETE /appearance` | `themeMode`, `colors` (произвольный JSONB); изменения шлют `settings.updated` |

### 8.5. Публичный каталог

`:id` в маршрутах фильма/подборки — внутренний UUID **или** kinopoisk ID. Для `GET /films/:id` рекомендуется UUID из ответа, но kinopoisk ID тоже принимается.

| Метод и путь | Назначение |
|---|---|
| `GET /films?q=&year=&type=&genre=&country=&sort=&order=&page=&limit=` | только `isBlocked=false`; `sort` ∈ `createdAt, year, ratingKinopoisk, nameRu, lastSyncAt` |
| `GET /films/:id` | стабильная нормализованная схема + активные `resources` (по `priority`) + видимые `relations` |
| `GET /films/:id/raw` | `{id, kinopoiskId, sourceVersion, lastSyncAt, raw}`; 404 для заблокированного |
| `GET /films/:id/resources` | только `isActive=true`, сортировка по `priority` |
| `GET /films/:id/relations` | связи; цель-фильм скрывается, если она заблокирована |
| `GET /collections`, `GET /collections/:id` | публичные подборки; заблокированные фильмы исключаются из `items` |

### 8.6. Администрирование фильмов

| Метод и путь | Назначение |
|---|---|
| `POST /admin/films/import?dryRun=true&sourceVersion=...` | один объект или массив Кинопоиска. `dryRun=true` — preview diff без записи и без лога. 200 `{dryRun,sourceVersion,summary,items}` |
| `GET /admin/films/import-log?action=&kinopoiskId=&page=&limit=` | журнал импорта/ошибок по строкам, `payload` доступен |
| `GET /admin/films?q=&blocked=&source=&...` | админский список; `blocked` — boolean |
| `GET /admin/films/:id` | полная карточка: все вкладки + `rawJson` + `fieldOverrides` |
| `PATCH /admin/films/:id` | нормализованные поля, `countries`, `genres`, опционально `source` (`manual` — полная блокировка, `kinopoisk`/`mixed` — снять). Каждое изменённое поле попадает в `fieldOverrides` |
| `POST /admin/films/:id/resync` | без тела / `{}` — применить сохранённый `raw_json` (или свежий из API при `KINOPOISK_API_TOKEN`); с телом `{raw}` или самим raw JSON — применить переданный JSON. Ручные правки не затираются |
| `POST /admin/films/:id/block` | `{isBlocked?:true, reason?}`; `isBlocked:false` — разблокировать |
| `PUT/DELETE /admin/films/:id/attributes/:key` | значение — любой JSON, включая `null`; ключ `[A-Za-z0-9_.:-]{1,100}` |
| `POST/PATCH/DELETE /admin/films/:id/resources(/:resourceId)` | `provider, resourceType(stream\|page\|trailer\|buy\|rent), title?, url, language?, quality?, isOfficial?, isActive?, priority?, metadata?` |
| `POST/PATCH/DELETE /admin/films/:id/relations(/:relationId)` | `relationType(related\|sequel\|prequel\|same_universe\|external_page)`, `targetFilmId?` ИЛИ `externalUrl?`, `title?`, `description?`, `priority?`, `metadata?` |

### 8.7. Подборки, модерация, метрики, система

| Метод и путь | Назначение |
|---|---|
| `GET/POST /admin/collections`, `GET/PATCH/DELETE /admin/collections/:id` | CRUD; `isPublic` |
| `POST /admin/collections/:id/items` | `{filmId}` (UUID или kinopoisk ID) в конец |
| `PUT /admin/collections/:id/order` | `{filmIds:[uuid,...]}` — полный новый порядок; обязан содержать все текущие фильмы ровно по одному разу |
| `DELETE /admin/collections/:id/items/:itemId` | удалить позицию и сжать `position` |
| `GET/POST /admin/blocklist`, `PATCH/DELETE /admin/blocklist/:id` | блоклист предмодерации по `kinopoiskId` |
| `GET /admin/audit-log?actorId=&action=&entityType=&entityId=&page=&limit=` | только admin |
| `GET /admin/metrics/overview?days=30` | дашборд: `latest`, `series`, `totals`, `topFilms`, `cohortRetention` |
| `POST /admin/metrics/recompute` | `{days}` (1..90) — пересчитать `metrics_daily` и вернуть overview |
| `GET /admin/system/info` | безопасная сводка конфигурации (без секретов) |
| `POST /uploads/images` | Bearer, `multipart/form-data`: `file` (JPEG/PNG/WebP/GIF) + `folder` (posters\|avatars\|collections\|misc) → `{key,bucket,url,contentType,size}` |
| `GET /health` | `/api/v1/health`: статус API/БД/Redis |

### 8.8. Kinopoisk: ручная загрузка, очередь и настройки

Все маршруты ниже требуют JWT роли `admin` или `moderator`. Ключ API не передаётся в этих запросах — он берётся из `KINOPOISK_API_TOKEN` на сервере.

| Метод и путь | Назначение |
|---|---|
| `POST /admin/kinopoisk/films/:kinopoiskId/fetch?dryRun=true` | Ручной режим: запрос `GET {KINOPOISK_API_BASE_URL}/api/v2.2/films/{kinopoiskId}` и импорт результата. `dryRun=true` — только diff. 20 запросов/мин. Ответ — `ImportResult` |
| `GET /admin/kinopoisk/settings` | Настройки авто-режима и прокси; `apiKeyConfigured` (boolean), сам ключ не возвращается |
| `PATCH /admin/kinopoisk/settings` | `{autoEnabled?, autoIntervalMinutes?, autoBatchSize?, autoDelayMs?, autoMaxAttempts?, imageProxyEnabled?, imageProxyBaseUrl?}` |
| `POST /admin/kinopoisk/queue` | `{kinopoiskIds?: number[], from?: number, to?: number, refetch?: boolean}` → `{requested, enqueued, skipped, refetch}`. Список и диапазон можно комбинировать; лимит 5000 ID за раз |
| `GET /admin/kinopoisk/queue?status=pending\|processing\|done\|failed&kinopoiskId=&page=&limit=` | Задачи очереди + глобальные `counts` по статусам |
| `POST /admin/kinopoisk/queue/:id/retry` | Вернуть FAILED/DONE-задачу в PENDING, сбросить попытки и ошибку |
| `DELETE /admin/kinopoisk/queue/:id` | Удалить задачу (нельзя во время PROCESSING) |
| `GET /api/v1/images/<path>` | Прокси изображения Kinopoisk по пути после `/images/` (см. 10.7) |
| `GET /api/v1/images/get-kinopoisk-image/<path>` | Прокси прямого Yandex-адреса |

Настройки по умолчанию: `autoEnabled=false`, интервал 60 мин, батч 5, пауза 1500 мс, попыток 3, `imageProxyEnabled=true`. Авто-воркер запускается раз в минуту, но реально обрабатывает очередь только если включён `autoEnabled`, прошёл интервал с прошлого запуска и в очереди есть готовые PENDING-задачи. При включении авто-режима `lastAutoRunAt` сбрасывается, поэтому первый запуск происходит в ближайшую минуту.

### 8.9. Пользовательские заявки на фильмы

Обычный пользователь (любая авторизованная роль) не пишет в каталог напрямую, а создаёт заявку. Модератор/администратор проверяет её и только потом импортирует фильм.

| Метод и путь | Назначение |
|---|---|
| `POST /film-submissions` | Bearer (любая роль). `{kinopoiskId?: number, payload?: object, note?: string}` — нужен `kinopoiskId` и/или `payload` с `payload.kinopoiskId`. 201, статус `pending`. Лимит 10/мин, до 20 pending-заявок на пользователя, payload ≤ 256 КБ |
| `GET /film-submissions/my?page=&limit=` | Свои заявки со статусом, комментарием модератора и привязанным фильмом |
| `GET /admin/film-submissions?status=pending\|approved\|rejected&page=&limit=` | Очередь заявок для admin/moderator |
| `GET /admin/film-submissions/:id` | Заявка целиком, включая `payload` |
| `POST /admin/film-submissions/:id/approve` | `{comment?}`. Импортирует `payload`, либо (если payload нет) запрашивает фильм у Kinopoisk API по `kinopoiskId`; фильм проходит обычные защиты `fieldOverrides`/`source=manual` |
| `POST /admin/film-submissions/:id/reject` | `{comment?}` — отклонить с причиной, которую увидит пользователь |

## 9. Синхронизация `flora.profile v2`

`POST /api/v1/sync/import` принимает JSON профиля как есть (не обёрнутый) и раскладывает его по таблицам:

| Секция входа | Куда попадает |
|---|---|
| `profile.{id,nickname,avatarUri,createdAt,lastLoginAt}` | `users`: `profileId`, `nickname`, `avatarUri`, `profileCreatedAt`, `profileLastLoginAt` |
| `favorites[]` | `favorites` — upsert по `(user_id, film_id)` |
| `watchHistory[]` | `watch_history` — upsert по `(user_id, film_id)` |
| `resumePoints[]` | `resume_points` — upsert по `(user_id, movie_id, season_index, episode_index)` |
| `activityEvents[]` | `activity_events` — `createMany skipDuplicates`; `userId` из тела игнорируется; `metadata.filmId` → `film_id` |
| `sessions[]` | `sessions_log` — upsert по `(user_id, session_id)`; длительность не уменьшается |
| `settings` | `user_settings` (`language`, `theme`) |
| `appearance` | `user_appearance` (`themeMode`, `colors` JSONB) |
| `searchHistory`, `onboarding`, `updatePreferences` | JSONB-колонки `users` с теми же именами |
| всё тело целиком | `users.flora_profile_raw` (неизвестные поля не теряются; включая будущие версии схемы) |

Невалидные элементы пропускаются и отражаются в `skipped` ответа; импорт не падает. Ответ содержит счётчики по секциям, `profileUpdated`, `settingsUpdated`, `appearanceUpdated`, `skipped`.

`GET /api/v1/profile/export` собирает данные обратно в объект с `schema:"flora.profile"`, `version:2`; `searchHistory`, `onboarding`, `updatePreferences` возвращаются как есть, `settings`/`appearance` — нормализованными. Сырые события отдаются в том же виде, в каком были приняты (`timestamp` → ISO, `metadata`).

## 10. Фильмы: RAW → NORMALIZED → EXTENSIONS

### 10.1. `FILM_FIELD_MAP`

Единственный источник правды — [`backend/src/config/film-field-map.ts`](backend/src/config/film-field-map.ts). Добавление поля из новой версии API Кинопоиска = одна запись в `FILM_FIELD_MAP` (+ колонка в `schema.prisma`), а не правки в импортере.

```ts
nameRu: { column: 'nameRu', type: 'text', label: 'Название (RU)', editable: true },
ratingKinopoiskVoteCount: { column: 'ratingKinopoiskVotes', type: 'int', ... },
countries: { ... } // см. FILM_ARRAY_MAP: film_countries / film_genres
```

Типы значений: `string` (varchar с `maxLength`), `text` (без ограничения длины), `int`, `float`, `boolean`, `bigint`.

### 10.2. Мягкая валидация

* Обязателен только `kinopoiskId` (положительное целое). Если его нет — строка помечается ошибкой (`action:"failed"`), остальные строки продолжают импортироваться.
* Остальные поля: неверный тип/слишком длинная строка не роняют импорт — поле пропускается и попадает в `warnings`, а прежнее значение в БД сохраняется. `null`/пустая строка не затирают существующие данные.
* Сырой объект сохраняется в `raw_json` всегда, поэтому неизвестные поля не теряются.

### 10.3. `source`, `fieldOverrides` и что делает resync

| `source` | Значение | Что обновляет импорт/resync |
|---|---|---|
| `kinopoisk` | Все нормализованные поля получены из источника, ручных переопределений нет | все нормализованные поля, страны, жанры, `raw_json`, `source_version`, `last_sync_at` |
| `mixed` | Часть полей изменена вручную; их имена перечислены в `field_overrides` | только поля, которых нет в `fieldOverrides`; остальные сохраняются. `raw_json` обновляется всегда |
| `manual` | Полная ручная блокировка карточки | ни одно нормализованное поле, ни страны/жанры не меняются; обновляются только `raw_json`, `source_version`, `last_sync_at` |

Переходы:

* `PATCH /admin/films/:id` с полями → поля добавляются в `fieldOverrides`, `source` становится `mixed`.
* `PATCH` с `source:"manual"` → полная блокировка; `source:"kinopoisk"`/`"mixed"` снимает её (итог пересчитывается по `fieldOverrides`: `mixed` при непустом списке, иначе `kinopoisk`).
* `countries`/`genres` тоже могут быть переопределены вручную и тогда входят в `fieldOverrides`.
* Снять отдельное переопределение можно, только явно перезаписав поле; автоматического «забывания» overrides нет — это сознательно.

### 10.4. Preview diff, импорт и журнал

1. `POST /api/v1/admin/films/import?dryRun=true` с тем же телом возвращает `summary` и `items[]`: `action` (`created|updated|unchanged|failed`), `changes[{field,label,from,to}]`, `warnings`, `lockedFields`, `rawChanged`, `sourceVersionChanged`.
2. Подтверждение — тот же запрос без `dryRun`. Каждая строка обрабатывается в отдельной транзакции; ошибка строки не отменяет остальные.
3. `film_import_log` пишет `film_id, kinopoisk_id, source_version, payload, action, error, row_index, imported_by, imported_at`. В `payload` — исходный JSON строки. `GET /admin/films/import-log` отдаёт журнал с фильтрами `action` и `kinopoiskId`.
4. `source_version`: приоритет `X-Source-Version` заголовок → query `sourceVersion` → поле `sourceVersion` в JSON → `FILM_SOURCE_VERSION` из env. `last_sync_at` — время сервера (UTC), всегда обновляется.

### 10.5. Resync

`POST /admin/films/:id/resync`:

1. Если в теле передан JSON фильма (или `{raw: {...}}`) — применяется он.
2. Иначе, если задан `KINOPOISK_API_TOKEN`, backend запрашивает `GET {KINOPOISK_API_BASE_URL}/api/v2.2/films/{kinopoiskId}` с `X-API-KEY`. При ошибке сети/ключа используется сохранённый `raw_json` с предупреждением в ответе.
3. Без токена — заново применяется `FILM_FIELD_MAP` к сохранённому `raw_json`.

Ответ: `{film, resync:{source:'request'|'kinopoisk_api'|'stored_raw', warning, item}}`.

### 10.6. Ручная загрузка, очередь и авто-режим Kinopoisk

**Предусловие:** `KINOPOISK_API_TOKEN` заполнен в `.env`, backend перезапущен. В админке ключ не вводится и не показывается — только статус «задан/не задан».

Ручной режим (одна карточка, сразу):

```bash
API=https://api.dispatcherio.ru/api/v1
TOKEN=$(curl -fsS -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"admin@dispatcherio.ru","password":"..."}' | jq -r .accessToken)

# 1) preview diff без записи в БД и без внешнего import-лога
curl -fsS -X POST "$API/admin/kinopoisk/films/666/fetch?dryRun=true" \
  -H "Authorization: Bearer $TOKEN" | jq

# 2) получить и импортировать (upsert; fieldOverrides/source=manual соблюдаются)
curl -fsS -X POST "$API/admin/kinopoisk/films/666/fetch" \
  -H "Authorization: Bearer $TOKEN" | jq '.summary, .items[0].action'
```

Автоматический режим (очередь):

```bash
# поставить ID и/или диапазон в очередь
curl -fsS -X POST "$API/admin/kinopoisk/queue" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"kinopoiskIds":[301,666],"refetch":false}' | jq
curl -fsS -X POST "$API/admin/kinopoisk/queue" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"from":900,"to":950}' | jq

# включить авто-режим: раз в 30 минут, по 3 фильма, пауза 2 секунды между запросами
curl -fsS -X PATCH "$API/admin/kinopoisk/settings" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"autoEnabled":true,"autoIntervalMinutes":30,"autoBatchSize":3,"autoDelayMs":2000}' | jq
```

Как работает воркер (`backend/src/kinopoisk/kinopoisk-queue.worker.ts`):

1. Каждую минуту проверяет `autoEnabled`, наличие ключа и `autoIntervalMinutes` с прошлого запуска.
2. Берёт до `autoBatchSize` задач `PENDING` с `nextAttemptAt <= now` (сначала старые).
3. Каждую задачу атомарно переводит в `PROCESSING`, увеличивает `attempts`, запрашивает Kinopoisk API, импортирует через `FilmImportService.importOne()`.
4. Успех → `DONE` + `film_id`; ошибка → `PENDING` с `lastError` и отложенным `nextAttemptAt` (5, 10, 15… минут), после `autoMaxAttempts` → `FAILED`.
5. Между задачами ждёт `autoDelayMs`; после батча обновляет `lastAutoRunAt`, пишет аудит `kinopoisk.queue.process`.
6. Задачи, застрявшие в `PROCESSING` из-за рестарта backend, при старте возвращаются в `PENDING`.

Повторный enqueue существующего `kinopoiskId` по умолчанию пропускается. `refetch:true` сбрасывает DONE/FAILED/PENDING-задачу (кроме PROCESSING) и позволяет обновить карточку из источника. При одобрении заявки с `payload` внешний API не вызывается; при заявке только с `kinopoiskId` — вызывается.

Ошибки Kinopoisk API: 404 → `404 Film ... was not found`; 401/403 → `502` с подсказкой проверить `KINOPOISK_API_TOKEN`; 429 → `429`; таймаут → `502`. Ключ в тексты ошибок и логи не попадает.

### 10.7. Прокси изображений Kinopoisk

Ссылки на постеры заменяются на публичный origin **до сериализации JSON-ответа** глобальным interceptor’ом:

| Источник | Публичный URL |
|---|---|
| `https://kinopoiskapiunofficial.tech/images/posters/kp/666.jpg` | `https://api.dispatcherio.ru/images/posters/kp/666.jpg` |
| `http://kinopoiskapiunofficial.tech/images/posters/kp_small/666.jpg` | `https://api.dispatcherio.ru/images/posters/kp_small/666.jpg` |
| `https://avatars.mds.yandex.net/get-kinopoisk-image/…` | `https://api.dispatcherio.ru/get-kinopoisk-image/…` |

Переписываются поля `posterUrl`, `posterUrlPreview`, `coverUrl`, `logoUrl` — в публичном каталоге, админских ответах, подборках, `targetFilm` связей, избранном, истории, `/profile/export` и т.п. **Не переписываются** поддеревья `rawJson`, `raw`, `payload`, `metadata`, `attributes`, `floraProfileRaw`, а также чужие домены и уже проксированные URL. `GET /films/:id/raw` поэтому возвращает исходные адреса, а кнопка «Сырые данные» показывает `raw_json` как есть.

При ручном `PATCH /admin/films/:id` backend делает обратное преобразование (`toSourceUrl`): если админка прислала `https://api.dispatcherio.ru/images/...`, в БД сохраняется исходный `https://kinopoiskapiunofficial.tech/images/...`. Поэтому смена `imageProxyBaseUrl` в настройках сразу применяется ко всем карточкам и не даёт двойного префикса. Если админ загружает новый постер через MinIO, сохраняется обычный `/storage/...` URL.

Как работает запрос к прокси:

* Nginx: `/images/<path>` → `backend /api/v1/images/<path>`; `/get-kinopoisk-image/<path>` → `backend /api/v1/images/get-kinopoisk-image/<path>`. Только `GET`/`HEAD`.
* Backend (`ImageProxyService`) сам идёт на `https://kinopoiskapiunofficial.tech/images/<path>` (или на Yandex для `get-kinopoisk-image`), **вручную следит за 302** и повторяет запрос к `avatars.mds.yandex.net`, пока не получит картинку. Клиент видит только наш домен и не видит upstream-редирект.
* Редиректы разрешены только на `*.yandex.net` / `*.kinopoiskapiunofficial.tech` по HTTPS, не более 5 шагов; API-ключ в запросы за картинками не передаётся. Принимаются только `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif`; SVG и не-картинки отклоняются. Размер ограничен `IMAGE_PROXY_MAX_BYTES`, таймаут — `IMAGE_PROXY_TIMEOUT_MS`.
* Ответ: `Content-Type` оригинала, `Cache-Control: public, max-age=2592000, immutable`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: cross-origin`. Nginx дополнительно кеширует ответы на диске (`flora_images`, до 2 ГБ, 30 дней) — том `nginx_cache`.

Настройки в админке: раздел **Kinopoisk → Прокси изображений** — включение/выключение и «Публичный origin прокси» (например, `https://api.dispatcherio.ru`, без `/images`). Если меняете origin на другой домен, направьте его на этот сервер и проксируйте `/images/` и `/get-kinopoisk-image/` в backend; после правки Nginx-конфига пересоберите Nginx:

```bash
docker compose up -d --build nginx
```

Локальная проверка backend без Nginx: `GET http://localhost:3000/api/v1/images/posters/kp/666.jpg`. В production публичный путь — `https://api.dispatcherio.ru/images/posters/kp/666.jpg` (через Nginx). Проверка после деплоя: `curl -I https://api.dispatcherio.ru/images/posters/kp/666.jpg` должен вернуть `200` и `Content-Type: image/...` без редиректа.

Тесты только на проксирование:

```bash
cd backend
pnpm exec jest --runInBand src/image-proxy
```

`image-proxy.service.spec.ts` проверяет rewrite URL, вложенные poster-поля, неприкосновенность `rawJson`/`metadata`, обратный `toSourceUrl`, следование 302 Kinopoisk → Yandex, прямой Yandex-путь, запрет SSRF-редиректов, не-image Content-Type, 404, лимит размера, лимит редиректов, path traversal и отключённый прокси. `image-proxy.controller.spec.ts` проверяет реальный Nest-маршрут `/api/v1/images/*`, `HEAD` и заголовки. Внешняя сеть в этих тестах не используется (fetch подменяется).

### 10.8. Заявки пользователей на фильмы

Пользовательский сценарий:

```bash
# любой авторизованный пользователь (access-токен клиента)
curl -fsS -X POST "$API/film-submissions" -H "Authorization: Bearer $USER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"kinopoiskId":666,"note":"Пожалуйста, добавьте фильм"}' | jq

# или с готовым JSON Кинопоиска внутри payload
curl -fsS -X POST "$API/film-submissions" -H "Authorization: Bearer $USER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"payload":{"kinopoiskId":666,"nameRu":"Форсаж"},"note":"Добавьте, пожалуйста"}' | jq
```

Контракт: `{ "payload": { ... }, "note": "..." }` либо `{ "kinopoiskId": 666, "note": "..." }`. `payload` обязан содержать положительный `kinopoiskId`; если переданы и `kinopoiskId`, и `payload`, они должны совпадать. После создания заявка получает `status:"pending"` и не влияет на каталог. Повторная pending-заявка того же пользователя на тот же фильм возвращает 409.

Модерация в панели: **Модерация → Заявки на фильмы** (доступно admin и moderator). «Проверить» открывает payload, комментарий и поле решения:

* **Одобрить** → `POST /admin/film-submissions/:id/approve`. Если payload приложен — импортируется он; если нет — backend запрашивает фильм у Kinopoisk API по `kinopoiskId` и импортирует ответ. Импорт идёт через `FilmImportService.importMany` (лог импорта, audit `film_submission.approve`, соблюдение `fieldOverrides`/`source=manual`, blocklist). При ошибке импорта заявка остаётся PENDING.
* **Отклонить** → `POST /admin/film-submissions/:id/reject` с необязательным комментарием; комментарий и `reviewedAt` видны пользователю в `GET /film-submissions/my`.

Пользователь не может одобрить собственную заявку: `/admin/film-submissions/*` закрыт ролью admin/moderator. Payload лимитирован 256 КБ на заявку; 20 pending-заявок на пользователя; 10 создания в минуту.

## 11. WebSocket

* URL: `wss://api.dispatcherio.ru/api/v1/ws` (Socket.IO, path `/api/v1/ws`; Nginx делает upgrade).
* Аутентификация в handshake: `auth: { token: "<access JWT>", deviceId?: "<id>" }` (поддерживается и `Authorization: Bearer ...`). Невалидный токен получает `unauthorized` и принудительный disconnect.
* Каждое соединение входит в комнату `user:{userId}`; события отправляются только туда.

```js
import { io } from 'socket.io-client';

const socket = io('https://api.dispatcherio.ru', {
  path: '/api/v1/ws',
  transports: ['websocket', 'polling'],
  auth: { token: accessToken, deviceId: 'tv-living-room' },
});

socket.on('connected', ({ userId }) => console.log('online', userId));
socket.on('resume.updated', (payload) => { /* {action, resumePoint?, id?, count?} */ });
socket.on('favorite.updated', (payload) => { /* {action:'add'|'update'|'remove'|'sync', favorite?, filmId?, count?} */ });
socket.on('settings.updated', (payload) => { /* {action:'settings'|'settings.reset'|'appearance'|..., settings?, appearance?} */ });
```

`resume.updated` / `favorite.updated` / `settings.updated` отправляются после коммита изменений (включая `/sync/import` — с `action:"sync"` и счётчиком). При блокировке пользователя его сокеты закрываются. Для нескольких инстансов backend подключается `@socket.io/redis-adapter`; при недоступном Redis используется in-memory adapter (single instance).

## 12. Метрики и аналитика

`metrics_daily` (PK — дата UTC) считается из:

| Поле | Определение |
|---|---|
| `dau` | distinct `user_id` в `activity_events` за день |
| `wau` / `mau` | distinct `user_id` за 7 / 30 дней, включая день (`occurred_at`, UTC) |
| `sessions_started`, `avg_session_duration_seconds` | `sessions_log` по `started_at` за день |
| `events_count`, `new_users` | события за день / пользователи с `created_at` в этот день |
| `view_users`, `favorite_users`, `favorite_adds` | пользователи с `view_film` / с `add_favorite` за день; количество `add_favorite` |
| `favorite_conversion_rate` | `favorite_users / view_users` за день (0, если просмотров нет) |
| `top_films` | топ-10 `view_film` по `film_id` за день, с названием |

`GET /admin/metrics/overview?days=N` дополнительно считает:

* `topFilms` за период (по `view_film`, топ-10);
* `cohortRetention` — недельные когорты регистрации: `size` пользователей с `users.created_at` в эту неделю (UTC, с понедельника), `activeUsers[k]` / `retention[k]` — сколько из них имели `activity_events` на k-й неделе после недели регистрации. Прошедшие недели — числа, будущие — `null`.

Обновление: `@Cron('7 * * * *')` ежечасно пересчитывает сегодня и вчера; при старте в фоне досчитываются последние 14 дней; кнопка/`POST /admin/metrics/recompute` пересчитывает до 90 дней. Всё время — UTC. DAU/WAU/MAU строятся по `activity_events`: пользователь без событий (только `sessions_log`) в активность не попадёт.

## 13. Файлы (MinIO)

* Backend создаёт `flora-public` (public-read только на `s3:GetObject`) и `flora-backups` (приватный) при старте; для бэкапов ставится lifecycle-правило `backups/` → удаление через `BACKUP_RETENTION_DAYS`.
* Загрузка: `POST /api/v1/uploads/images`, Bearer, JPEG/PNG/WebP/GIF до `UPLOAD_MAX_BYTES`. Ключ — `<folder>/<year>/<uuid>.<ext>`; SVG не принимается осознанно (inline-XSS).
* Публичный URL — `${PUBLIC_STORAGE_BASE_URL}/${key}`; Nginx проксирует `/storage/` в MinIO только для `GET`/`HEAD` (запись через Nginx запрещена). В панели кнопка «Загрузить» есть у URL-полей постера/обложки/логотипа.

## 14. Безопасность и приватность

* Пароли — bcrypt (cost 12), пароли admin CLI — не короче 12 байт.
* Refresh-токены: 48 случайных байт, в БД только SHA-256; rotation + reuse detection. Access-токен не отзывается при logout (короткий TTL); при блокировке статус проверяется в БД. При очистке данных пользователя (`POST /admin/users/:id/reset`) увеличивается `session_version`, поэтому ранее выданные access-токены также перестают действовать.
* Секреты и `.env` не попадают в git/образы; API не логирует тела, query-строки и заголовок Authorization.
* Nginx access-log не пишет query string, поэтому коды из `/link/status?code=...` не оседают в логах. Приложение логирует только метод, путь, статус и время ответа.
* `activityEvents`, `watchHistory`, `searchHistory` — персональные данные: админка показывает только агрегаты; отдельные тексты/метаданные не входят в ответы `/admin/users*`. Admin может изменить отображаемые счётчики (поправка хранится в `users.admin_activity_offsets`, не создаёт событий) и необратимо очистить данные пользователя, не удаляя аккаунт. Полный экспорт и удаление аккаунта — самим пользователем.
* CORS по умолчанию выключен; для браузерного клиента с другого origin задайте явный список `CORS_ORIGINS`.
* `helmet` включён (CSP отключён, чтобы не ломать Swagger UI), HSTS в production — забота Nginx.
* Throttler хранит счётчики в памяти процесса: при горизонтальном масштабировании нужен Redis-storage.
* `KINOPOISK_API_TOKEN` хранится только в окружении. Он не возвращается в `/admin/kinopoisk/settings` (только флаг `apiKeyConfigured`), не пишется в аудит и не передаётся в запросы за изображениями.
* Прокси изображений работает только с фиксированными upstream-хостами и путями `/images/...` и `/get-kinopoisk-image/...`; редиректы разрешены только на HTTPS-хосты `*.yandex.net` / `*.kinopoiskapiunofficial.tech` (до 5 шагов). Это исключает SSRF через параметр URL. Принимаются только растровые image Content-Type; SVG отклоняется.
* Пользовательские заявки на фильмы не меняют каталог до одобрения; payload ограничен 256 КБ, 20 pending-заявок на пользователя, создание — 10/мин. Проверять и одобрять может только admin/moderator.

## 15. Бэкапы PostgreSQL

`infra/scripts/backup-postgres.sh`:

1. `docker compose exec -T postgres pg_dump -Fc | gzip -9` → временный файл;
2. `backend/node dist/cli/upload-backup.js` читает gzip со stdin и кладёт объект в приватный `flora-backups` (`backups/postgres/flora-<timestamp>.dump.gz`);
3. результат печатается в stdout (для cron-лога), временный файл удаляется.

Установка cron (путь замените на фактический):

```bash
sudo cp infra/cron/flora-backup /etc/cron.d/flora-backup
sudo sed -i 's#/opt/flora#/opt/flora#g' /etc/cron.d/flora-backup  # если проект в другом каталоге — поправьте путь
sudo chmod 644 /etc/cron.d/flora-backup
```

Проверка вручную:

```bash
chmod +x infra/scripts/backup-postgres.sh
sudo ./infra/scripts/backup-postgres.sh
```

Восстановление: извлеките `.dump.gz` из приватного бакета, затем

```bash
gunzip -c flora-<timestamp>.dump.gz | \
  docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner'
```

(для чистой БД флаги `--clean --if-exists` можно опустить).

## 16. Локальная разработка

### Backend

```bash
cd backend
pnpm install          # pnpm 11: конфиг в pnpm-workspace.yaml (hoisted, allowBuilds)
pnpm prisma:generate
pnpm test             # 33 unit-теста, из них 17 — только проксирование изображений
pnpm exec jest --runInBand src/image-proxy   # только тесты проксирования
pnpm typecheck
pnpm build
```

Для запуска нужны PostgreSQL/Redis/MinIO (проще всего через compose) и переменные окружения. `ConfigModule` читает `.env` из `backend/` или корня репозитория. `pnpm start:dev` слушает `PORT`.

### Admin

```bash
cd admin
pnpm install
VITE_DEV_API_TARGET=http://localhost:3000 pnpm dev
# http://localhost:5173/admin/
```

Vite проксирует `/api` на `VITE_DEV_API_TARGET`; в production SPA использует относительный `/api/v1` и работает с тем же origin. Сборка: `pnpm build` → `admin/dist/`; Nginx-образ забирает её на этапе `docker compose build nginx`.

### Prisma

```bash
pnpm prisma:deploy                                      # применить миграции
pnpm exec prisma migrate dev --name <name>              # новая миграция в разработке
pnpm exec prisma studio                                 # просмотр БД
```

После изменения `schema.prisma` пересоздайте SQL-миграцию или добавьте новую; `GIN(raw_json)` и `CHECK` для `film_relations` добавлены в конец начальной миграции вручную (Prisma их не выражает).

## 17. Веб-панель

Стек панели: **React 18 + Ant Design 5 + React Router 6 + TanStack Query 5 + Recharts + dnd-kit**. Refine не подключался: панель обращается к типизированному REST API напрямую через собственный axios-клиент (с автоматическим refresh при 401). Визуально это layout в духе Ant Design Pro.

Разделы:

| Маршрут | Что умеет |
|---|---|
| `/admin/login` | вход по `POST /auth/login`; роли `user` вход запрещён |
| `/admin/dashboard` | карточки DAU/WAU/MAU/сессии, график активности, сессии/новые пользователи, воронка избранного, топ фильмов, сводка |
| `/admin/users` | поиск, фильтры, пагинация; карточка с устройствами и счётчиками; редактирование учётной записи, дат активности и счётчиков; очистка данных без удаления аккаунта; смена роли, блокировка/разблокировка |
| `/admin/devices` | вкладки «Устройства» и «Коды сопряжения», удаление устройства, отмена кода |
| `/admin/films` | поиск/фильтры, source/blocked, переход в карточку и импорт |
| `/admin/films/import` | вставка JSON или файл, `sourceVersion`, preview diff, подтверждение импорта, журнал с payload и ошибками по строкам |
| `/admin/films/:id` | hero с бейджем источника; вкладки «Основное» (включая страны/жанры и блокировку resync), «Сырые данные» (Resync), «Ресурсы для просмотра», «Связанные страницы», «Доп. атрибуты»; кнопки «Импорт JSON» и «Блокировать» |
| `/admin/kinopoisk` | ручная загрузка по kinopoiskId (preview / импорт), очередь с add/retry/delete, настройки авто-режима (интервал, батч, задержка, попытки) и прокси изображений (вкл/выкл, публичный origin, пример URL) |
| `/admin/collections` | список, создание, редактирование, публичность, удаление; drawer с drag-n-drop порядка и добавлением/удалением фильмов |
| `/admin/moderation` | заявки пользователей на фильмы (проверка payload, одобрение/отклонение), блоклист (создание, вкл/выкл, удаление) и аудит-лог (только для admin) |
| `/admin/analytics` | конверсия, топ фильмов, тепловая таблица retention по недельным когортам, пересчёт метрик |
| `/admin/settings` | учётная запись, адреса API/Swagger/панели, лимиты, версия источника, безопасность сессии |

Панель намеренно не показывает `activityEvents`/`watchHistory`: их можно получить только от пользователя через `/api/v1/profile/export`. Вместо этого администратор может скорректировать отображаемые счётчики и очистить данные пользователя, сохранив аккаунт.

## 18. Принятые решения и ограничения

* **Один инстанс.** Очереди/фоновые задачи — in-process (`@nestjs/schedule`); throttler in-memory; Socket.IO adapter поддерживает Redis, но для нескольких реплик backend понадобится общий storage для throttler.
* **Срок жизни refresh-токена фиксирован** (`JWT_REFRESH_TTL_DAYS`), refresh-токены не привязаны к устройству; при смене пароля/блокировке отзываются все токены.
* **Логин не привязан к устройству.** `devices.lastSeenAt` обновляется отдельными вызовами `POST/PATCH /devices`, событиями и сессиями с `deviceId`.
* **Email-подтверждение, восстановление пароля, 2FA** не реализованы.
* **Роль `moderator`** может управлять контентом (фильмы, подборки, блоклист, метрики), но не пользователями/устройствами/аудитом.
* **`source_version`** — строка, не валидируемая по semver; смысл задаёт администратор/источник.
* **`KINOPOISK_API_TOKEN`** нужен для ручной/автоматической загрузки по kinopoiskId, одобрения заявок без payload и Resync из API. Без него Resync и одобрение заявки с payload продолжают работать по сохранённому/присланному JSON; авто-воркер ждёт ключ и не тратит попытки задач.
* **Авто-загрузка Kinopoisk** — in-process воркер одного инстанса: тик раз в минуту, интервал/батч/задержка/попытки настраиваются в БД. Для нескольких реплик нужен внешний lock (например, Redis/БД advisory lock), иначе возможна параллельная обработка очереди.
* **Очередь Kinopoisk** — одна запись на kinopoiskId; повторный enqueue без `refetch` пропускается. Прерванные рестартом PROCESSING-задачи возвращаются в PENDING. Лимит 5000 ID за один enqueue.
* **Прокси изображений** заменяет origin на `imageProxyBaseUrl` (настраивается в админке), но пути `/images/` и `/get-kinopoisk-image/` должен обслуживать Nginx этого стека (или ваш внешний прокси с теми же маршрутами). Сырой `raw_json` не переписывается.
* **Заявки пользователей** — отдельная очередь `film_submissions`; пользователь не пишет в `films` напрямую. При одобрении заявки без payload нужен доступ к Kinopoisk API; при ошибке импорта заявка остаётся PENDING.
* **Образ MinIO.** Официальные бесплатные образы MinIO стали недоступны для анонимного pull; см. предупреждение в разделе 5.1. Compose использует закреплённый Bitnami Legacy-образ, который можно заменить через `MINIO_IMAGE`.
* **Массовые импорт/батчи** ограничены размером тела (`JSON_BODY_LIMIT`, по умолчанию 12mb) и `IMPORT_MAX_ITEMS`.

## 19. Диагностика

| Симптом | Что проверить |
|---|---|
| `backend` не стартует / `restarting` | `docker compose logs backend`; чаще всего `JWT_ACCESS_SECRET` < 32 символов в production, занятый `PORT` или ошибка `DATABASE_URL` |
| `nginx` не стартует | `docker compose logs nginx`; обычно нет сертификата в `/etc/letsencrypt/live/api.dispatcherio.ru` — запустите bootstrap |
| 502 от Nginx | `docker compose ps`, health backend, `docker compose logs nginx backend` |
| `prisma migrate deploy` падает | проверьте `POSTGRES_*` и что том `postgres_data` доступен; пароль в `DATABASE_URL` URL-safe |
| 401 на всех админских запросах | срок access истёк и refresh не сработал: проверьте, что `JWT_REFRESH_TTL_DAYS` и cookie/localStorage не очищены; перелогиньтесь |
| 429 | сработал throttler; подождите минуту или поднимите лимиты под свой профиль нагрузки |
| пустая метрика DAU/WAU | активность считается только по `activity_events`; проверьте `POST /events/batch` и `occurred_at` в UTC |
| MinIO upload 503 | `docker compose logs minio backend`; проверьте `MINIO_ROOT_USER/PASSWORD` и healthcheck |
| Swagger UI 404 в production | заданы ли `DOCS_BASIC_USER`/`DOCS_BASIC_PASSWORD`; без них документация намеренно отключена |
| Сборка admin падает на pnpm v11 | не удаляйте `allowBuilds`/`nodeLinker` из `admin/pnpm-workspace.yaml`: esbuild должен иметь право на install-скрипт |
| Kinopoisk fetch/approve возвращает 503 `KINOPOISK_API_TOKEN is not configured` | добавьте ключ в `.env`, затем `docker compose up -d backend` (backend читает env только при старте) |
| Kinopoisk fetch возвращает 502/401/403/429 | проверьте ключ и лимит тарифа kinopoiskapiunofficial.tech; 429 снимите уменьшением `autoBatchSize` и увеличением `autoIntervalMinutes`/`autoDelayMs` |
| Очередь Kinopoisk стоит в PENDING | включён ли `autoEnabled`, задан ли ключ, прошёл ли `autoIntervalMinutes`; воркер тикает раз в минуту, `lastAutoRunAt` показывает прошлый запуск. FAILED-задачи перезапускаются кнопкой «Повторить» |
| Постеры не открываются / 404 на `/images/...` | пересоберите Nginx после изменения конфига (`docker compose up -d --build nginx`); проверьте, что `imageProxyBaseUrl` указывает на домен, где Nginx обслуживает `/images/` и `/get-kinopoisk-image/`; `docker compose logs backend nginx` |
| Прокси изображения отдаёт 502 | upstream Kinopoisk/Yandex недоступен, изменил редирект на неразрешённый хост, либо Content-Type не image; проверьте `curl -I` напрямую к источнику и логи backend |
| Изменил `imageProxyBaseUrl`, старые картинки не поменялись | обновите страницу/API-запрос: URL переписываются на лету при каждом ответе; в БД хранятся исходные адреса. Кеш Nginx привязан к старому URL и новому пути не мешает |
