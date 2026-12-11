---
feature: "site-domains"
category: "core"
access: "Список адресов — wedding.view (COUPLE | PLANNER | PLATFORM_ADMIN); добавление, удаление, проверка DNS и выбор основного — wedding.manage (PLATFORM_ADMIN); языки сайта — settings.edit (COUPLE | PLANNER | PLATFORM_ADMIN); /site/resolve и /site/tls-allowed — без входа (сервер сайта и Caddy)"
source: "apps/api/src/modules/site-domains/domains.controller.ts"
module: SiteDomainsModule
tags:
  - wedding-platform
  - фича
  - core
---

> [[02-Функциональность|← Назад к функциональности]]

# site-domains

Адреса сайта свадьбы: поддомен платформы и свои домены пары, проверка записи DNS, основной адрес, от которого строятся ссылки приглашений. Один сервер [[site-dolce-vita]] обслуживает все свадьбы и выбирает свадьбу по адресу запроса; языки сайта меняют пара, организатор и администратор.

## Использование

Для админки (вход обязателен):

```
GET    /weddings/:weddingId/website/domains                     wedding.view; адреса и подсказка для DNS
POST   /weddings/:weddingId/website/domains                     wedding.manage; {"hostname":"example.test"}
DELETE /weddings/:weddingId/website/domains/:domainId           wedding.manage; 204
POST   /weddings/:weddingId/website/domains/:domainId/verify    wedding.manage; проверка DNS
POST   /weddings/:weddingId/website/domains/:domainId/primary   wedding.manage; сделать основным
PUT    /weddings/:weddingId/languages                           settings.edit; {"languages":["ru","en"]}
```

Для сервера сайта и обратного прокси (открытые маршруты `@Public()`):

```
GET /site/resolve?host=anna-mikhail.sites.example.test&frontendKey=dolce-vita   свадьба по адресу
GET /site/tls-allowed?domain=example.test                                        200 — выпускать сертификат
```

## Описание

### Адреса сайта

Адрес — запись `Domain` сайта свадьбы ([[plans/site-domains/adr/adr-01|ADR-01]]): хост без схемы, пути и порта, в нижнем регистре, IDN — в punycode (`normalizeHostname` из `packages/contracts/src/domain.ts`, одна функция для админки, API и сайта; [[adr/adr-2026-12-11-site-domains|ADR сессии]], D1). IP, `localhost` без поддомена, путь и схема — 400 с текстом «Нужен адрес вида example.test…».

- **Вид** (`DomainKind`): `SUBDOMAIN` — `<slug>.<SITES_BASE_DOMAIN>`, проверен сразу (DNS платформы уже покрывает его записью `*`); `CUSTOM` — свой домен пары, до проверки DNS сайт по нему не открывается (`verifiedAt = null`).
- **Создание сайта** ([[site-content]]) заводит адреса в той же транзакции: прежний `siteUrl` из настроек свадьбы становится основным проверенным адресом — по нему уже выданы ссылки, — а поле настроек очищается; поддомен платформы создаётся из slug, если задан `SITES_BASE_DOMAIN`. Адрес, занятый другой свадьбой, пропускается (`ON CONFLICT DO NOTHING`); IP, нестандартный порт (кроме `*.localhost`) и не-ASCII имя не переносятся — такой `siteUrl` остаётся в настройках запасным (D17). Поддомен не следует за сменой slug свадьбы: дальше он меняется только в блоке «Адреса» (D20).
- **Добавление** под блокировкой свадьбы: адрес этого сайта уже есть — 409 «Этот адрес у сайта уже есть»; адрес другой свадьбы — 409 «Адрес уже занят» (чья свадьба, не раскрывается); у сайта уже 10 адресов — 409. Поддомен платформы, добавленный вручную, сразу проверен.
- **Основной адрес** у сайта один (частичный уникальный индекс в SQL). Первый проверенный адрес у сайта без основного становится основным сам. Основным может стать только проверенный адрес, иначе 409; удалить основной нельзя — 409 «сначала сделайте основным другой».
- **Удаление** и **смена основного** просят сервер сайта забыть адреса свадьбы — см. «Сброс кэша адресов».
- Нет сайта — 404 «Сайт свадьбы ещё не создан»; адрес чужого сайта — 404.

### Проверка DNS

`POST …/verify` (`domain-verifier.ts`, D3): свой домен проходит проверку, если у него CNAME на `SITES_BASE_DOMAIN` (без порта) или A/AAAA на один из адресов `SITES_PUBLIC_IPS`.

- Запросы — `Resolver` из `node:dns/promises`, таймаут 3 с, 2 попытки; сбой DNS считается «записи нет». DNS спрашивается без блокировки свадьбы, запись `verifiedAt` — под блокировкой.
- Ответ `{ ok, problem, domain }`: `NOT_FOUND` — записи нет (админка советует проверить позже: изменения у регистратора видны не сразу), `WRONG_TARGET` — запись ведёт не на сервер платформы. Неудачная проверка прежнюю не отменяет: уже проверенный адрес остаётся проверенным.
- Не заданы ни `SITES_BASE_DOMAIN`, ни `SITES_PUBLIC_IPS` — проверять не с чем, 409. Поддомен платформы проверяется без DNS.
- Адреса `*.localhost` по RFC 6761 всегда ведут на свою машину: их принимает и проверяет без DNS только платформа, у которой сам домен — `localhost` (например `SITES_BASE_DOMAIN=localhost:3002`, адрес `anna.localhost:3002`). Так работают разработка и e2e без регистратора.
- `GET …/domains` отдаёт подсказку для админки: `baseDomain` и `dnsTarget` — `cname` (домен платформы без порта) и `addresses` (из `SITES_PUBLIC_IPS`). Ответ — `Cache-Control: no-store`.

### Основной адрес и ссылки

Основной проверенный адрес — единственное место правила `site-address.ts` (`siteUrlFrom`, D2). От него строятся ссылки приглашений ([[invitations]]), адрес предпросмотра черновика и сброс кэша ([[site-content]]), поле `siteUrl` в ответе свадьбы ([[weddings]]). Схема — `https://`, для `*.localhost` — `http://`. Запасной адрес — `WeddingSettings.siteUrl`: у свадьбы без сайта на платформе (демо на `WEDDING_ID`) и у сайта, чей прежний адрес не удалось перенести. У свадьбы с сайтом `siteUrl` через `PATCH /weddings/:weddingId/management` больше не меняется — 409 «адреса — в разделе «Сайт», блок «Адреса»».

### Выбор свадьбы по адресу

Один сервер dolce-vita на все свадьбы ([[plans/site-domains/adr/adr-02|ADR-02]], `sites/dolce-vita/lib/wedding-host.ts`, `proxy.ts`). Прокси Next.js перед каждой страницей и маршрутом (кроме статики `_next/static`, `_next/image`, `art/`, `favicon.ico`) решает, что делать с запросом:

- Задан `WEDDING_ID` или `CONTENT_SOURCE=fixtures` — сервер обслуживает одну свадьбу, как раньше (разработка, e2e, демо).
- Иначе адрес берётся из `Host`; `X-Forwarded-Host` — только при `TRUST_PROXY=true` (за своим прокси), иначе подделанный заголовок выбирал бы свадьбу.
- `GET <API_URL>/site/resolve?host=…&frontendKey=dolce-vita`: API отвечает только про проверенный адрес сайта нужного дизайна (`weddingId`, `primaryHost`, `primaryUrl`, `isPrimary`), иначе 404. Порт `:80`/`:443`, регистр и точка в конце при поиске отбрасываются.
- **Кэш адресов** — в памяти процесса (на `globalThis`, общий для прокси и маршрутов): найденный адрес — 5 минут, неизвестный — 1 минута, по 1000 записей в каждом из двух раздельных кэшей (поток выдуманных адресов не вытесняет настоящие, D6, D16). Сбой API не стирает знание: отдаётся прошлая запись.
- **Неосновной адрес** — переход 308 на основной с тем же путём и параметрами; фрагмент `#<токен>` браузер переносит сам. Ответ — `Cache-Control: no-store`: основной адрес может смениться снова, а запомненный браузером переход водил бы по кругу (D16). Если кэш помнит взаимные переходы двух адресов, обе записи спрашиваются у API заново.
- **Неизвестный адрес** — страница «Сайт не найден» с ответом 404 и `noindex`, язык — по `Accept-Language` браузера (ru, en, hy); маршрутам без страницы (`/api/*`, `/content-media/*`, `/media/*`) — пустой 404 (D8, экран — [[design/screens/site-dolce-vita|site-dolce-vita]]).
- **API недоступен и в кэше пусто** — 503 с `Retry-After: 30` без тела.
- Найденная свадьба передаётся страницам и маршрутам заголовком `x-site-wedding-id`; пришедший от браузера заголовок всегда отбрасывается. Наполнение, предпросмотр, фото наполнения и маршруты гостя берут свадьбу из `WEDDING_ID` или этого заголовка.

### Токен гостя и адрес сайта

Сервер сайта передаёт API свадьбу адреса в заголовке `x-site-wedding-id` вместе с токеном гостя (`GuestTokens`, `apps/api/src/modules/rsvp/guest-tokens.ts`, D5): маршруты гостя по приглашению ([[rsvp]]), альбомы гостя ([[gallery]]) и загрузки гостя ([[gallery-guest-uploads]]). Токен другой свадьбы на этом адресе получает тот же 404, что неверная ссылка: семья не увидит свой ответ в оформлении чужого сайта, и не видно, что токен настоящий. Без заголовка (демо-сайт на `WEDDING_ID`) свадьба не сверяется.

### Сброс кэша адресов

После смены основного адреса и удаления адреса API без ожидания зовёт `POST …/api/revalidate` с общим секретом и `{ weddingId }` в теле (`SiteNotifier`, D15, D16). Сервер сайта сбрасывает кэш наполнения этой свадьбы и забывает её адреса — следующее открытие спросит API заново. Адрес — `SITES_INTERNAL_URL` (внутренний адрес сервера сайтов, в образце выкладки `http://dolce-vita:3002`): свой домен пары может смотреть на чужой сервер, и секрет туда уходить не должен; без неё — основной адрес сайта (только `https://` или адрес разработки). Сбой изменение не отменяет: сайт забудет адреса через 5 минут. Общие правила сброса — [[site-content#Сброс кэша сайта]].

### Сертификаты

`GET /site/tls-allowed?domain=…` — 200 только для проверенного адреса, иначе 404 ([[plans/site-domains/adr/adr-03|ADR-03]]). Его спрашивает Caddy перед выпуском сертификата по запросу (on-demand TLS): чужой домен, направленный на сервер, не заставит выпускать сертификаты. Выкладка, записи DNS и сертификат на все поддомены — `deploy/README.md`, [[04-Интеграции#Обратный прокси и сертификаты]].

Оба маршрута `/site/resolve` и `/site/tls-allowed` — без входа, `Cache-Control: no-store`, под общим пределом маршрутов сайта (1200 запросов с адреса за 10 минут, 429; D4); названий свадеб и личных данных в ответе нет.

### Языки сайта

`PUT /weddings/:weddingId/languages` ([[plans/site-domains/adr/adr-04|ADR-04]]): список кодов, первый — основной (от 1 до 10 без повторов). У свадьбы с сайтом — только языки его дизайна (`siteSchemaOf(frontendKey).locales`, у `dolce-vita` — `ru`, `en`, `hy`), иначе 400 «У дизайна сайта нет языков: …»; без сайта — любые коды. Та же проверка — у `languages` в `PATCH …/management` (D18). Выключение языка тексты наполнения и анкеты не стирает; семьи с выключенным языком получают ссылку без языка в адресе ([[invitations#Токен и ссылка]]). Хранятся языки в `WeddingSettings.languages`; таблица `WebsiteLocale` удалена миграцией `20261211200000_site_domains`.

### Админка

- Блок «Адреса» в разделе «Сайт» (`apps/admin/src/pages/wedding/site/site-addresses.tsx`; экран — [[design/screens/admin-site-addresses|admin-site-addresses]], флоу — [[design/flows/site-custom-domain|site-custom-domain]]): список адресов с отметками «основной», «проверен» / «ждёт проверки» и вида адреса («поддомен платформы», «свой домен»). Администратор платформы добавляет свой домен (с подсказкой, какую запись DNS создать), проверяет его, делает основным и удаляет; остальные участники видят список и подсказку «менять адреса может администратор платформы». Без `SITES_BASE_DOMAIN` администратор видит предупреждение. Кнопки строки названы вместе с адресом («Проверить: <адрес>», D9); «Проверить» есть только у своего домена.
- Блок «Языки сайта» в настройках свадьбы (`apps/admin/src/pages/wedding/site-languages.tsx`, при `settings.edit`): у свадьбы с сайтом — отметки языков дизайна и выбор основного, без сайта — коды через запятую. Выключение языка — подтверждение «Семьи с этим языком получат ссылку на основном языке; тексты на нём сохранятся.» Экран — [[design/screens/admin-wedding|admin-wedding]].
- В «Управлении» у свадьбы с сайтом вместо поля адреса — текущий основной адрес и ссылка на блок «Адреса».

### Параметры

| Параметр | Значение | Источник |
|---|---|---|
| Адресов у сайта | 10 | `packages/contracts/src/domain.ts` (`DOMAINS_PER_WEBSITE_LIMIT`) |
| Длина имени | до 253 символов | `packages/contracts/src/domain.ts` (`HOSTNAME_MAX_LENGTH`) |
| Проверка DNS | таймаут 3 с, 2 попытки | `apps/api/src/modules/site-domains/domain-verifier.ts` |
| Кэш адресов dolce-vita | найденный — 5 мин, неизвестный — 1 мин, по 1000 записей | `sites/dolce-vita/lib/wedding-host.ts` (`KNOWN_TTL_MS`, `UNKNOWN_TTL_MS`, `CACHE_LIMIT`) |
| Запрос `resolve` с сайта | таймаут 5 с | `sites/dolce-vita/lib/wedding-host.ts` |
| 503 без кэша | `Retry-After: 30` | `sites/dolce-vita/proxy.ts` |
| Предел `/site/*` | 1200 запросов с адреса за 10 мин | `apps/api/src/modules/site-content/site-throttle.ts` |

Значения сняты из кода 2026-12-11.

### Известные ограничения

- Кэш адресов и счётчик предела `/site/*` — в памяти одного процесса: при нескольких экземплярах сервера сайта или API их нужно вынести.
- Сбой DNS при проверке выглядит как «записи нет» (`NOT_FOUND`).
- Сброс кэша адресов при недоступном сервере сайта не повторяется: старый основной адрес работает до 5 минут.
- Поддомен платформы не меняется вслед за slug свадьбы.
- Выкладка (`deploy/`) — образец на одном сервере; сертификат на все поддомены требует модуля DNS регистратора (`CADDY_DNS_MODULE`), без него — сертификат на каждый поддомен по запросу.

## Доступ

**COUPLE**, **PLANNER**, **PLATFORM_ADMIN** — список адресов (`wedding.view`) и языки сайта (`settings.edit`). Добавление, удаление, проверка и выбор основного адреса — только **PLATFORM_ADMIN** (`wedding.manage`): от основного адреса зависят ссылки гостей. Нет права — 403, не участник — 404 ([[wedding-access]]). `/site/resolve` и `/site/tls-allowed` открыты (`@Public()`): их вызывают сервер сайта и Caddy, отвечают только про проверенные адреса. Матрица — [[03-Доступы]].

## Интеграции

- [[04-Интеграции#PostgreSQL|PostgreSQL]] — `Domain`, `WeddingWebsite`, `WeddingSettings`.
- [[04-Интеграции#DNS|DNS]] — проверка записи CNAME или A/AAAA своего домена.
- [[04-Интеграции#Обратный прокси и сертификаты|Caddy]] — сертификаты по запросу через `/site/tls-allowed`, `X-Forwarded-Host` для сервера сайта.
- [[04-Интеграции#Сайты свадеб|Сайт свадьбы]] — `GET /site/resolve`, заголовок `x-site-wedding-id`, сброс кэша адресов.

## Sequence-диаграмма

```mermaid
sequenceDiagram
    actor Admin as Администратор платформы
    participant UI as Админка
    participant API
    participant DNS
    participant DB as PostgreSQL
    participant Site as Сервер dolce-vita
    participant Caddy
    actor Guest as Гость

    Admin->>UI: «Добавить адрес» example.test
    UI->>API: POST /weddings/:id/website/domains {hostname}
    alt не адрес
        API-->>UI: 400
    else занят или предел адресов
        API-->>UI: 409
    else
        API->>DB: Domain CUSTOM, не проверен
        API-->>UI: 201 (подсказка DNS: CNAME или A/AAAA)
    end

    Admin->>UI: «Проверить: example.test»
    UI->>API: POST …/domains/:domainId/verify
    API->>DNS: CNAME, A, AAAA
    alt CNAME на SITES_BASE_DOMAIN или A/AAAA из SITES_PUBLIC_IPS
        API->>DB: verifiedAt (основной, если основного нет)
        API-->>UI: 200 {ok: true}
    else записи нет или не туда
        API-->>UI: 200 {ok: false, problem}
    end

    Admin->>UI: «Сделать основным»
    UI->>API: POST …/domains/:domainId/primary
    API->>DB: блокировка свадьбы, один основной
    API-->>UI: 200
    opt есть SITE_REVALIDATE_SECRET
        API-)Site: POST <SITES_INTERNAL_URL>/api/revalidate {weddingId}
        Site->>Site: сброс наполнения и адресов свадьбы
    end

    Guest->>Caddy: https://old.example.test/invite#токен
    opt сертификата ещё нет
        Caddy->>API: GET /site/tls-allowed?domain=old.example.test
        API-->>Caddy: 200 (проверенный) или 404
    end
    Caddy->>Site: запрос, X-Forwarded-Host
    Site->>API: GET /site/resolve?host=…&frontendKey=dolce-vita (кэш 5 мин)
    alt адрес неизвестен
        API-->>Site: 404
        Site-->>Guest: 404 «Сайт не найден»
    else адрес не основной
        API-->>Site: 200 {isPrimary: false, primaryUrl}
        Site-->>Guest: 308 на основной адрес (no-store)
    else основной
        API-->>Site: 200 {weddingId, isPrimary: true}
        Site->>API: наполнение и запросы гостя с x-site-wedding-id
        Site-->>Guest: страница свадьбы
    else API недоступен, кэша нет
        Site-->>Guest: 503
    end
```

## Исходный файл

`apps/api/src/modules/site-domains/domains.controller.ts`

Ещё: `site-routing.controller.ts`, `domains.service.ts`, `domain-verifier.ts`, `site-address.ts` там же; `apps/api/src/modules/rsvp/guest-tokens.ts`; `packages/contracts/src/domain.ts`; `sites/dolce-vita/lib/wedding-host.ts`, `sites/dolce-vita/proxy.ts`; `deploy/`.

## См. также

- [[site-content]] — создание сайта заводит адреса; предпросмотр и сброс кэша по основному адресу
- [[site-dolce-vita]] — один сервер на все свадьбы, «Сайт не найден»
- [[invitations]] — ссылки от основного адреса
- [[weddings]] — `siteUrl` свадьбы без сайта, языки
- [[wedding-access]] — права `wedding.view`, `wedding.manage`, `settings.edit`

Решения плана — [[plans/site-domains/adr/adr-01|ADR-01]]…[[plans/site-domains/adr/adr-04|ADR-04]]; решения сессии реализации — [[adr/adr-2026-12-11-site-domains|ADR сессии]].
