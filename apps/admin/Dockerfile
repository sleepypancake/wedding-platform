# syntax=docker/dockerfile:1
# Админка (ADR-03 плана site-domains): статика за веб-сервером. Сборка из корня монорепо:
#   docker build -f apps/admin/Dockerfile -t wedding-admin .
# Админка ходит в API по /api своего же адреса: маршрут /api и /media к API задаёт
# внешний Caddy (deploy/Caddyfile). Переменных окружения у образа нет.

ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
# .env-файлы при сборке не читаются: секретов в бандле нет
ENV COREPACK_HOME=/corepack \
    WEDDING_NO_DOTENV=1
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@wedding/admin..."
RUN pnpm --filter "@wedding/admin^..." build \
  && pnpm --filter @wedding/admin build

FROM caddy:2-alpine AS runtime
# Caddy внутри образа только раздаёт файлы: без сертификатов и без API управления.
# Неизвестный путь отдаёт index.html — маршруты админки решает браузер.
COPY <<CADDYFILE /etc/caddy/Caddyfile
{
	admin off
	auto_https off
}

:8080 {
	root * /srv
	encode zstd gzip
	header /assets/* Cache-Control "public, max-age=31536000, immutable"
	header /index.html Cache-Control "no-cache"
	try_files {path} /index.html
	file_server
}
CADDYFILE
COPY --from=build /repo/apps/admin/dist /srv
RUN adduser -D -H -u 10001 web
ENV XDG_CONFIG_HOME=/tmp/caddy-config \
    XDG_DATA_HOME=/tmp/caddy-data
USER web
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
