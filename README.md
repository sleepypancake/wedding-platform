# Wedding Platform

Платформа для сайтов-приглашений на свадьбу: общий API и админка, у каждой
свадьбы — свой фронтенд под концепцию проекта.

> [!info] Состояние
> В админке есть вход, свадьбы, участники и гости; есть схема БД с миграциями и
> заготовка демо-сайта. Приглашений и сайта свадьбы с данными из API ещё нет.
> Архитектура и решения — `docs/01-Архитектура.md` и `docs/adr/`.

## Стек

| Часть | Технологии |
|---|---|
| Сайты-приглашения | Next.js (CSS, Motion, GSAP для анимаций) |
| Админка | React + Vite |
| API | NestJS, Zod, OpenAPI |
| Данные | PostgreSQL, Prisma, pg-boss, S3-совместимое хранилище |
| Репозиторий и тесты | pnpm workspaces, Vitest, Playwright |

## Быстрый старт для разработчика

Нужны Node.js 24.15+ (ветка 24), pnpm 10.34 и локально запущенная PostgreSQL.
`.env` для локальной разработки не нужен: у всех переменных есть значения по
умолчанию (`docs/01-Архитектура.md` → «Переменные окружения»).

Установить зависимости:

```bash
pnpm install
```

Создать базы для разработки и тестов:

```bash
createdb wedding_dev
createdb wedding_test
```

Применить миграции к `wedding_dev`:

```bash
pnpm db:migrate
```

Запустить API (порт 3000), админку (5173) и демо-сайт (3001):

```bash
pnpm dev
```

### Первый вход в админку

Регистрации нет: первую учётную запись заводят командой, остальное — из админки.
Сначала нужны
`pnpm install` и `pnpm db:migrate` (повторите после получения новых изменений).
Общие пакеты и Prisma Client должны быть собраны — это делает `pnpm dev`, без
него:

```bash
pnpm run deps:build
```

Команды работают с базой из `DATABASE_URL`, по умолчанию — `wedding_dev`. Пароль
(12–128 символов) спрашивается скрытым вводом дважды; из конвейера читается
первая строка stdin. Аргументом пароль не передаётся. Адреса ниже — примеры.

Администратор платформы (видит все свадьбы и добавляет участников):

```bash
pnpm --filter @wedding/api user:create --email admin@example.test --platform-admin
```

После этого откройте <http://localhost:5173>, войдите, создайте свадьбу и на
вкладке «Участники» добавьте пару или организатора. Админка покажет одноразовую
ссылку: по ней человек сам задаёт пароль (действует 72 часа). Писем платформа не
отправляет.

То же можно сделать командами. Свадьба:

```bash
pnpm --filter @wedding/api wedding:create --name "Тестовая свадьба" --slug test-wedding
```

Пользователь пары или организатора:

```bash
pnpm --filter @wedding/api user:create --email couple@example.test
```

Добавить его в свадьбу (`COUPLE` или `PLANNER`):

```bash
pnpm --filter @wedding/api member:add --email couple@example.test --wedding test-wedding --role COUPLE
```

Сменить забытый пароль можно новой ссылкой на вкладке «Участники» или командой
(все сессии пользователя завершатся):

```bash
pnpm --filter @wedding/api user:password --email couple@example.test
```

После 10 попыток входа на один email или 30 с одного IP за 15 минут API отвечает
отказом; счётчики сбрасывает перезапуск API.

> [!warning] Safari
> Вход проверен только в Chromium (e2e). Cookie с `Secure` на `http://localhost`
> в Safari не проверялась: если вход не сохраняется после перезагрузки страницы,
> запустите так (только локально):
>
> ```bash
> COOKIE_SECURE=false pnpm dev
> ```

### Проверки

```bash
pnpm lint
pnpm typecheck
pnpm build
```

Тесты (нужна запущенная PostgreSQL с `wedding_test`, миграции в неё применяются
сами):

```bash
pnpm test
```

Сценарии в браузере. Один раз поставить браузер:

```bash
pnpm exec playwright install --only-shell chromium
```

Прогон собирает проект, использует `wedding_test` (заново создаёт там тестовые
учётную запись и свадьбу) и занимает порты 3100, 5174, 3101:

```bash
pnpm test:e2e
```

### Изменения контракта и схемы

После изменения контракта API перегенерировать OpenAPI и клиент:

```bash
pnpm api:generate
```

После изменения `apps/api/prisma/schema.prisma` создать миграцию:

```bash
pnpm --filter @wedding/api db:migrate:dev --name <имя>
```

### Новый сайт свадьбы

Скопируйте `sites/demo` в `sites/<свадьба>`, в `package.json` копии задайте своё
имя пакета и свободный порт (в `dev` и `start`), затем выполните `pnpm install`.

Документацию можно открыть в Obsidian: File → Open Vault → папка `docs/`.

## Быстрый старт для AI-агента

1. Прочитать `docs/06-Agent-Quickstart.md` — точка входа с контекстом проекта.
2. Следовать правилам из `AGENTS.md`.
3. Обновлять документацию после изменений (`docs/07-Шаблон-документации.md`).

Правила приходят из шаблона AI-агентских правил (`docs/.template-manifest`);
обновления — через скилл `tt-sync-template`.

## Документация

| Файл | Содержание |
|---|---|
| `docs/01-Архитектура.md` | Архитектура, модель данных, ENV |
| `docs/02-Функциональность.md` | Фичи и модули |
| `docs/03-Доступы.md` | Роли и права |
| `docs/04-Интеграции.md` | Внешние системы |
| `docs/05-Sequence-диаграммы.md` | Диаграммы фич |
| `docs/06-Agent-Quickstart.md` | Быстрый старт для агента |
| `docs/features/`, `docs/plans/`, `docs/adr/` | Доки фич, планы, решения |
| `docs/design/` | Дизайн-слой: шаблоны, токены, доступность |

## Работа из песочницы (Docker Sandboxes)

Если проект открыт в Docker Sandbox (`sbx`), Git push из песочницы идёт по SSH
через проброшенный SSH-агент хоста. Приватный ключ в песочницу не копируется:
forwarding включён по умолчанию, когда на хосте задан `SSH_AUTH_SOCK`.

На хосте (один раз):

```bash
# опционально: SSH-доступ к самой песочнице (managed *.sbx в ~/.ssh/config);
# для git push не требуется — см. https://docs.docker.com/reference/cli/sbx/setup/
sbx setup ssh

# ключ — в SSH-агент хоста; проверка отпечатка
ssh-add ~/.ssh/id_ed25519
ssh-add -l
```

Внутри песочницы проверьте, что сокет и ключ видны:

```bash
echo "$SSH_AUTH_SOCK"     # непустой путь
ssh-add -l                # отпечаток совпадает с хостом
git push                  # по SSH, без копирования ключа
```

Если `SSH_AUTH_SOCK` пуст или ключ не виден (на хосте):

```bash
sbx settings get ssh.agentForwardingEnabled    # ожидается true
sbx settings set ssh.agentForwardingEnabled true
sbx settings set ssh.agentSocketPath "$SSH_AUTH_SOCK"   # для фиксированного агента
sbx daemon restart
```

Сеть песочницы должна разрешать Git-хост (`sbx policy ls`); remote должен быть
SSH (`git@<host>:...`) — для HTTPS SSH-агент не используется. Не копируйте
приватный ключ в песочницу и не используйте `sbx secret` для SSH.
Официальная документация: <https://docs.docker.com/reference/cli/sbx/setup/>.
