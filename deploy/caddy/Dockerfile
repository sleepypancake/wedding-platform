# syntax=docker/dockerfile:1
# Caddy для сервера платформы (ADR-03 плана site-domains).
# Сертификат на все поддомены платформы (*.<SITES_BASE_DOMAIN>) выпускается только через
# DNS-подтверждение, а для него Caddy нужен модуль под регистратора домена платформы.
# Модуль задаёт CADDY_DNS_MODULE в deploy/.env (как выбрать — deploy/README.md);
# пусто — собирается обычный Caddy, и поддомены получают сертификаты по одному.

ARG CADDY_VERSION=2

FROM caddy:${CADDY_VERSION}-builder AS build
ARG CADDY_DNS_MODULE=
RUN xcaddy build ${CADDY_DNS_MODULE:+--with "$CADDY_DNS_MODULE"}

FROM caddy:${CADDY_VERSION}-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
