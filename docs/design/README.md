---
title: "Дизайн-слой проекта"
tags:
  - wedding-platform
  - дизайн
aliases:
  - "Дизайн"
  - "UI"
category: index
platforms: [web]
conformance:
  web: "shadcn/ui (стиль base-nova) поверх Base UI"
themes: [light]
tokens:
  web: "apps/admin/src/index.css"
owner: "PLATFORM_ADMIN"
updated: "2026-12-11"
---

# Дизайн-слой проекта

> [!info] Что это
> Контракт дизайн-слоя проекта, а не готовая дизайн-система. Здесь нет цветов,
> значений токенов, платформенных решений и дизайн-правил — они у каждого проекта
> свои и заполняются в проекте. Шаблон задаёт структуру, формат и процесс;
> методические проверки (a11y, готовность) — это процесс, не дизайн-решение.

## Чего здесь нет

- цветов, палитр, тем и значений токенов;
- обязательных тиров, категорий и правил именования;
- конкретных чисел (размеры, отступы, контраст, тап-зоны);
- готовых компонентов, экранов и примеров;
- решений «native-first / гибрид / бренд» — это выбор проекта.

## Источник значений

Отдельных файлов токенов нет: значения — CSS-переменные shadcn/ui в
`apps/admin/src/index.css` (`:root`). В артефактах указываются их имена без значений.

С версии 0.10.0 значения — направление «свадебная бумага»
([[plans/admin-design/adr/adr-01|ADR-01 плана admin-design]]): тёплый фон `background`,
белые `card`/`popover`, шалфейно-оливковый `primary`/`ring`, льняные `secondary`/`muted`/`accent`,
терракотовая `destructive`, рамка поля `input`, линия `border`. Свои значения проекта сверх
shadcn: `ornament` (золото-шампань, только декор) и `card-shadow` (мягкая тёплая тень карточек).
Шрифты: `--font-heading` — Cormorant Garamond, `--font-sans` — Manrope, армянские буквы —
Noto Sans Armenian вторым в обоих стеках; пакеты `@fontsource-variable/*`, без внешних запросов.
Контраст пар значений проверяет тест `apps/admin/src/lib/contrast.test.ts`.
Тёмная тема там объявлена, но в админке не включается.

## Что заполнить в проекте

| Что | Где | Когда |
|---|---|---|
| Платформы | `platforms` в этом frontmatter | при старте проекта |
| Конформность по платформам | `conformance` | при старте проекта |
| Темы | `themes` | когда появляются темы |
| Источник значений | `tokens` (пути) или Figma styles / CSS vars / native theme | когда появляются значения |
| Профили платформ | `platforms/<p>.md` по `_template-platform.md` | когда платформа заявлена |
| Компоненты | `00-Шаблон-компонента.md` | при первом компоненте |
| Экраны/флоу | `01`, `02` | при первом экране/флоу |

## Куда класть артефакты

| Артефакт | Путь |
|---|---|
| Компонент | `components/<artifact>.md` |
| Экран | `screens/<artifact>.md` |
| Флоу | `flows/<artifact>.md` |
| Профиль платформы | `platforms/<p>.md` |
| Решение | `decisions/README.md` |
| Токены | `tokens/` (пути — в `tokens`) |

Каталоги создаются при первом артефакте; шаблоны (`00`–`02`) остаются на месте
как формы.

## Артефакты

| Артефакт | Категория | Платформы | Статус | Путь |
|---|---|---|---|---|
| `admin-login` | screen | web | draft | `screens/admin-login.md` |
| `admin-home` | screen | web | draft | `screens/admin-home.md` |
| `admin-wedding` | screen | web | draft | `screens/admin-wedding.md` |
| `admin-members` | screen | web | draft | `screens/admin-members.md` |
| `admin-guests` | screen | web | draft | `screens/admin-guests.md` |
| `admin-guests-import` | screen | web | draft | `screens/admin-guests-import.md` |
| `admin-guests-export` | screen | web | draft | `screens/admin-guests-export.md` |
| `admin-invitations` | screen | web | draft | `screens/admin-invitations.md` |
| `admin-responses` | screen | web | draft | `screens/admin-responses.md` |
| `admin-questions` | screen | web | draft | `screens/admin-questions.md` |
| `site-invite` | screen | web | draft | `screens/site-invite.md` |
| `admin-gallery` | screen | web | draft | `screens/admin-gallery.md` |
| `admin-album` | screen | web | draft | `screens/admin-album.md` |
| `admin-photo-queue` | screen | web | draft | `screens/admin-photo-queue.md` |
| `site-gallery` | screen | web | draft | `screens/site-gallery.md` |
| `site-dolce-vita` | screen | web | draft | `screens/site-dolce-vita.md` |
| `admin-accept-link` | screen | web | draft | `screens/admin-accept-link.md` |
| `admin-site-content` | screen | web | draft | `screens/admin-site-content.md` |
| `admin-site-addresses` | screen | web | draft | `screens/admin-site-addresses.md` |
| `site-publish` | flow | web | draft | `flows/site-publish.md` |
| `site-custom-domain` | flow | web | draft | `flows/site-custom-domain.md` |
| `rsvp-guest-link` | flow | web | draft | `flows/rsvp-guest-link.md` |
| `rsvp-admin-answer` | flow | web | draft | `flows/rsvp-admin-answer.md` |
| `page-header` | component | web | draft | `components/page-header.md` |
| `ornament` | component | web | draft | `components/ornament.md` |
| `empty-state` | component | web | draft | `components/empty-state.md` |
| `status-badge` | component | web | draft | `components/status-badge.md` |
| `wedding-nav` | component | web | draft | `components/wedding-nav.md` |
| `block-card` | component | web | draft | `components/block-card.md` |
| `photo-upload` | component | web | draft | `components/photo-upload.md` |
| `picture-picker` | component | web | draft | `components/picture-picker.md` |
| `site-rsvp-block` | component | web | draft | `components/site-rsvp-block.md` |
| `rsvp-answer-dialog` | component | web | draft | `components/rsvp-answer-dialog.md` |
| `rsvp-history` | component | web | draft | `components/rsvp-history.md` |

Индекс ведёт проект; ревью проверяет, что новый артефакт здесь есть.

## С чего начать

1. Заполни `platforms` и `conformance` — какие платформы и какая модель.
2. Создай профили `platforms/<p>.md` из `_template-platform.md`.
3. Зафиксируй источник значений: токены, Figma styles, CSS vars, native theme.
   Токенов может не быть — тогда `tokens` пуст, а источник указан здесь.
4. Скопируй `00` в `components/<artifact>.md` и заполни.
5. Скопируй `01` в `screens/<artifact>.md` и заполни.
6. Прогони `docs/playbooks/design-review.md`.

## Готовность слоя

- [ ] `platforms` и `conformance` заполнены.
- [ ] Для каждой платформы есть профиль.
- [ ] Источник значений зафиксирован (токены или иной источник).
- [x] Есть минимум один компонент и один экран.
- [ ] A11y проверена, статус записан в артефакте.
- [ ] В артефактах и созданных профилях не осталось плейсхолдеров (`<...>`, «заполнить», `TODO`); формы и справочники не считаются (07 → «Дизайн-доки»).

## Порядок чтения

Канон маршрута для всех ролей и скиллов дизайн-слоя (скилл `design-layer` ссылается сюда).

| Задача | Читать | Не читать |
|---|---|---|
| Правка токена | этот файл → `03-Токены.md` → файл токенов проекта | чужие артефакты |
| Компонент | + `00-Шаблон-компонента.md` → `04-Доступность.md` → профиль платформы | экраны и флоу |
| Экран/флоу | + `01-Шаблон-экрана.md` / `02-Шаблон-флоу.md` | другие экраны |
| Ревью | `design-review.md` → дифф → затронутые доки | код вне диффа |

## Источники правды

1. **Design source** — Figma, Penpot, Sketch или другой инструмент проекта (ссылка в `source`).
2. **Токены** — файлы проекта, пути в `tokens` (формат выбирает проект).
3. **Решения** — доки этого каталога, заполненные проектом.
4. **Реализация** — поле `code` артефакта; сгенерированные артефакты не правятся вручную.

Если решения нет — **спроси пользователя**, не выдумывай значение, правило или платформу.

## Статусы

| Поле | Значения | Смысл |
|---|---|---|
| `status` | `draft` / `stable` / `deprecated` | готовность артефакта |
| `updated` | ISO-дата | последнее содержательное изменение |
| `owner` | команда/роль | кто принимает решение |

Политику deprecation, версионирования и ревью проект определяет сам; шаблон её не навязывает.

## ИБ

- Только заглушки: `figma.example.com`, `test-user`, `example.test`.
- Никаких внутренних адресов, реальных имён и пользовательских данных.
- Скриншоты и экспорты — только с mock-данными.

## Ссылки

- `00-Шаблон-компонента.md` · `01-Шаблон-экрана.md` · `02-Шаблон-флоу.md`
- `03-Токены.md` · `04-Доступность.md` · `_template-platform.md`
- `tokens/README.md`
- `decisions/README.md`
- `docs/playbooks/design-artifact.md` · `docs/playbooks/design-review.md`
