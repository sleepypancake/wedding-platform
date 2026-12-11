# syntax=docker/dockerfile:1
# API свадебной платформы (ADR-03 плана site-domains). Сборка из корня монорепо:
#   docker build -f apps/api/Dockerfile -t wedding-api .
# Цели: runtime (по умолчанию) — сервер API; migrate — `prisma migrate deploy`, запускается
# отдельно перед новой версией API (deploy/README.md).
#
# Переменные задаются только при запуске, в образ не попадают:
#   DATABASE_URL, INVITATION_TOKEN_KEY, MEDIA_URL_KEY, SITE_REVALIDATE_SECRET,
#   SITES_BASE_DOMAIN, SITES_PUBLIC_IPS, SITES_INTERNAL_URL, COOKIE_SECURE,
#   STORAGE_DRIVER, STORAGE_DIR, S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID,
#   S3_SECRET_ACCESS_KEY, S3_REGION

ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV COREPACK_HOME=/corepack
RUN corepack enable
WORKDIR /repo

# Сборка: все зависимости API и пакетов, от которых он зависит
FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter "@wedding/api..."
RUN pnpm --filter @wedding/api db:generate \
  && pnpm --filter "@wedding/api^..." build \
  && pnpm --filter @wedding/api build

# Миграции: тот же исходный код и prisma CLI, без root
FROM build AS migrate
USER node
WORKDIR /repo/apps/api
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

# Только зависимости для работы, без dev
FROM base AS prod-deps
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter "@wedding/api..."

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=prod-deps /repo/package.json /repo/pnpm-workspace.yaml ./
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=prod-deps /repo/packages/contracts packages/contracts
COPY --from=build /repo/packages/contracts/dist packages/contracts/dist
COPY --from=prod-deps /repo/apps/api/package.json apps/api/package.json
COPY --from=prod-deps /repo/apps/api/node_modules apps/api/node_modules
COPY --from=build /repo/apps/api/dist apps/api/dist
# папка для STORAGE_DRIVER=local; в docker-compose на неё смонтирован том
RUN mkdir -p /data/storage && chown node:node /data/storage
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "dist/main.js"]
