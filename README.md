# Wedding Platform

Платформа для сайтов-приглашений на свадьбу: общий API и админка, у каждой
свадьбы — свой фронтенд под концепцию проекта.

> [!info] Состояние
> Код ещё не создан. Стек и архитектура зафиксированы в
> `docs/01-Архитектура.md` и `docs/adr/`.

## Стек

| Часть | Технологии |
|---|---|
| Сайты-приглашения | Next.js (CSS, Motion, GSAP для анимаций) |
| Админка | React + Vite |
| API | NestJS, Zod, OpenAPI |
| Данные | PostgreSQL, Prisma, pg-boss, S3-совместимое хранилище |
| Репозиторий и тесты | pnpm workspaces, Vitest, Playwright |

## Быстрый старт для разработчика

Нужны Node.js 24 LTS, pnpm 10 и PostgreSQL. Команды заработают после
инициализации кода (появления `package.json`).

```bash
pnpm install
```

```bash
pnpm test
```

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
