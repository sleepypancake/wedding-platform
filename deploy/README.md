# Выкладка платформы на свой сервер

Образец запуска всей платформы на одном сервере ([ADR-03 плана site-domains](../docs/plans/site-domains/adr/adr-03.md)):
база PostgreSQL, API, админка, сервер сайтов dolce-vita и Caddy, который выпускает
сертификаты HTTPS и раскладывает запросы по сервисам. Подойдёт любой VPS с Docker.

Все адреса ниже — вымышленные (`example.test`); подставь свои.

| Файл | Что это |
|---|---|
| `docker-compose.yml` | сервисы и их переменные |
| `Caddyfile` | адреса, сертификаты, маршруты |
| `caddy/Dockerfile` | Caddy с модулем DNS регистратора — для сертификата на все поддомены |
| `../apps/api/Dockerfile`, `../apps/admin/Dockerfile`, `../sites/dolce-vita/Dockerfile` | образы приложений |

## Что понадобится

1. **Сервер** с Docker и Docker Compose, открытые порты 80 и 443. Его публичный адрес дальше —
   `192.0.2.10` (вымышленный).
2. **Домен платформы** у регистратора, например `example.test`. Из него берутся:
   - адрес админки — `admin.example.test` (`ADMIN_HOST`);
   - домен сайтов — `sites.example.test` (`SITES_BASE_DOMAIN`): сайт каждой свадьбы получает
     адрес `<slug>.sites.example.test` автоматически.

   Домен сайтов лучше держать отдельным поддоменом, а не самим `example.test`: тогда slug
   свадьбы не совпадёт с адресом админки.
3. **Доступ к DNS регистратора по API** — нужен, чтобы выпустить один сертификат на все
   поддомены сайтов. Нет такого — см. «Без модуля DNS» ниже.

## Записи DNS у регистратора домена платформы

| Имя | Тип | Значение | Зачем |
|---|---|---|---|
| `admin.example.test` | A | `192.0.2.10` | админка |
| `sites.example.test` | A | `192.0.2.10` | цель CNAME для своих доменов пар |
| `*.sites.example.test` | A | `192.0.2.10` | сайты свадеб на поддоменах |

Если у сервера есть IPv6 — добавь такие же записи AAAA.

## Свои домены пар

Пара покупает домен сама (например, `anna-and-mark.example.test`) и у своего регистратора
делает одну запись:

- **поддомен** (`www.anna-and-mark.example.test`) — `CNAME` на `sites.example.test`;
- **корневой домен** (`anna-and-mark.example.test`) — `A` на `192.0.2.10` (адрес должен быть
  в `SITES_PUBLIC_IPS`): у корня домена CNAME обычно нельзя.

Дальше администратор в админке: «Сайт» → блок «Адреса» → «Добавить адрес» → «Проверить».
Сертификат для адреса Caddy выпустит при первом открытии — и только если адрес проверен.
Подсказка с нужной записью показана прямо в блоке «Адреса».

## Переменные (`deploy/.env`)

Создай на сервере файл `deploy/.env` (в git он не попадает) и задай значения. Ключи и пароли
генерируй на сервере, никому не пересылай.

| Переменная | Пример | Как получить / что это |
|---|---|---|
| `POSTGRES_PASSWORD` | — | `openssl rand -hex 24` (без спецсимволов: он входит в адрес базы) |
| `INVITATION_TOKEN_KEY` | — | `openssl rand -base64 32`; **не меняй** после запуска — старые ссылки приглашений перестанут работать |
| `MEDIA_URL_KEY` | — | `openssl rand -base64 32` |
| `SITE_REVALIDATE_SECRET` | — | `openssl rand -hex 32`: API просит сайт обновиться после публикации |
| `SITES_BASE_DOMAIN` | `sites.example.test` | домен сайтов; поддомены свадеб и цель CNAME |
| `SITES_PUBLIC_IPS` | `192.0.2.10` | адреса сервера через запятую (IPv4 и IPv6) для проверки записей A/AAAA |
| `ADMIN_HOST` | `admin.example.test` | адрес админки |
| `ACME_EMAIL` | `owner@example.test` | почта для писем центра сертификации о сроках |
| `CADDY_DNS_MODULE` | — | модуль Caddy под регистратора (см. ниже) |
| `CADDY_DNS_PROVIDER` | — | имя этого модуля в Caddyfile |
| `CADDY_DNS_API_TOKEN` | — | ключ API регистратора для этого модуля |
| `STORAGE_DRIVER` | `local` | `local` — фото на диске сервера (том `storage-data`); `s3` — во внешнем хранилище |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION` | — | только при `STORAGE_DRIVER=s3` |

Что задано в `docker-compose.yml` и менять не нужно: `COOKIE_SECURE=true`, адрес базы,
`API_URL` для сайта, `TRUST_PROXY=true` (сайт за Caddy берёт адрес из `X-Forwarded-Host`),
`SITES_INTERNAL_URL` (API просит сервер сайтов обновиться по внутренней сети: общий секрет не
уходит на домены пар).
`WEDDING_ID` не задаётся: один сервер сайтов обслуживает все свадьбы.

### Сертификат на все поддомены (модуль DNS)

Сертификат `*.sites.example.test` центр сертификации выдаёт только после проверки через DNS,
поэтому Caddy собирается с модулем под твоего регистратора. В каталоге модулей Caddy (раздел
`caddy-dns`) найди модуль регистратора и впиши:

- `CADDY_DNS_MODULE` — путь модуля, как он указан в каталоге;
- `CADDY_DNS_PROVIDER` — короткое имя провайдера из его описания;
- `CADDY_DNS_API_TOKEN` — ключ API, выпущенный у регистратора (только права на DNS-записи).

Если модулю нужно больше одного параметра, поправь блок `tls` у `*.{$SITES_BASE_DOMAIN}` в
`Caddyfile` по описанию модуля.

### Без модуля DNS

Оставь `CADDY_DNS_*` пустыми и в `Caddyfile` замени у блока `*.{$SITES_BASE_DOMAIN}`

```
tls {
	dns {$CADDY_DNS_PROVIDER} {$CADDY_DNS_API_TOKEN}
}
```

на

```
tls {
	on_demand
}
```

Тогда каждый поддомен получит свой сертификат при первом открытии (адреса платформы
проверены сразу). Минус — у центра сертификации есть недельный предел новых сертификатов на
домен: при десятках новых свадеб в неделю нужен модуль DNS.

## Первый запуск

Команды — из корня репозитория на сервере.

```bash
docker compose -f deploy/docker-compose.yml build
```

```bash
docker compose -f deploy/docker-compose.yml run --rm migrate
```

```bash
docker compose -f deploy/docker-compose.yml up -d
```

Первый пользователь — администратор платформы (пароль спросит команда):

```bash
docker compose -f deploy/docker-compose.yml run --rm api node dist/cli/main.js user:create --email owner@example.test --platform-admin
```

Остальные команды учётных записей (`wedding:create`, `member:add`, `user:password`,
`media:cleanup`) запускаются так же: `... run --rm api node dist/cli/main.js <команда>`.

Открой `https://admin.example.test` и войди.

## Обновление версии

```bash
git pull
```

```bash
docker compose -f deploy/docker-compose.yml build
```

Миграции — до запуска новой версии API, отдельной командой (не при старте: несколько
экземпляров не должны мигрировать одновременно):

```bash
docker compose -f deploy/docker-compose.yml run --rm migrate
```

```bash
docker compose -f deploy/docker-compose.yml up -d
```

## Что важно знать

- **Секреты** живут только в `deploy/.env` на сервере; в образы они не попадают
  (`.dockerignore` исключает все `.env*`).
- **Данные** — в томах Docker: `db-data` (база), `storage-data` (фото при `local`),
  `caddy-data` (сертификаты). Не удаляй тома при обновлении (`down -v` удалит их).
- **Резервные копии** базы и хранилища этим образцом не настроены — это следующий план.
- **Один экземпляр API.** Пределы частоты запросов считаются в памяти процесса; для
  нескольких экземпляров их нужно вынести в общее хранилище.
- **Режим одной свадьбы** (`WEDDING_ID` у сайта, без адресов) остаётся для разработки и
  отдельного сервера под одну свадьбу; в этом образце не используется.
