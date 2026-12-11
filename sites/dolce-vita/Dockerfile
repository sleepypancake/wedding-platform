# syntax=docker/dockerfile:1
# Сайт dolce-vita (ADR-03 плана site-domains): один сервер на все свадьбы, свадьба — по
# адресу запроса. Сборка из корня монорепо:
#   docker build -f sites/dolce-vita/Dockerfile -t wedding-dolce-vita .
#
# Переменные задаются только при запуске, в образ не попадают:
#   API_URL, SITE_REVALIDATE_SECRET, TRUST_PROXY (true за Caddy),
#   WEDDING_ID (только для режима одной свадьбы, без адресов)

ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
# .env-файлы при сборке не читаются: секретов в образе нет
ENV COREPACK_HOME=/corepack \
    NEXT_TELEMETRY_DISABLED=1 \
    WEDDING_NO_DOTENV=1 \
    __NEXT_PROCESSED_ENV=true
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@wedding/site-dolce-vita..."
RUN pnpm --filter "@wedding/site-dolce-vita^..." build \
  && pnpm --filter @wedding/site-dolce-vita build

# output: 'standalone' — сервер Next.js с нужными ему файлами, без pnpm
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3002 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/sites/dolce-vita/.next/standalone ./
COPY --from=build --chown=node:node /repo/sites/dolce-vita/.next/static sites/dolce-vita/.next/static
COPY --from=build --chown=node:node /repo/sites/dolce-vita/public sites/dolce-vita/public
USER node
WORKDIR /app/sites/dolce-vita
EXPOSE 3002
CMD ["node", "server.js"]
