---
title: "Sequence-диаграммы"
tags:
  - wedding-platform
  - диаграммы
  - sequence
aliases:
  - "Sequence-диаграммы"
  - "Диаграммы"
category: diagrams
---

# Sequence-диаграммы

> [[README|← Назад к оглавлению]]

> [!info]
> Все диаграммы написаны на Mermaid и рендерятся нативно в Obsidian.
>
> **Источник правды** — секция `## Sequence-диаграмма` в атомарном доке каждой фичи (`docs/features/<feature-name>.md`). Данная страница — агрегатор с embeds.

> [!tip] Поддержание актуальности
> При изменении логики фичи — обновляйте диаграмму **в атомарном доке фичи**, а не здесь. Центральная страница подхватит изменения автоматически через embeds.

---

## 1. Общий flow приложения

> Запланированный сценарий — полная диаграмма в [[01-Архитектура#Sequence-диаграмма: общий flow|Архитектура]].

---

## Диаграммы фич

### auth

![[auth#Sequence-диаграмма]]

### wedding-access

![[wedding-access#Sequence-диаграмма]]

### weddings

![[weddings#Sequence-диаграмма]]

### wedding-members

![[wedding-members#Sequence-диаграмма]]

### guests

В атомарном доке две диаграммы: добавление семьи и импорт из файла (браузер читает файл → предпросмотр → применение под `lockWedding`).

![[guests#Sequence-диаграмма]]

### rsvp

![[rsvp#Sequence-диаграмма]]

### gallery-guest-uploads

![[gallery-guest-uploads#Sequence-диаграмма]]

### site-content

Сохранение раздела → публикация → сброс кэша сайта → гость открывает сайт.

![[site-content#Sequence-диаграмма]]

### site-domains

Администратор добавляет адрес → проверка DNS → основной адрес → сброс кэша сайта; гость → Caddy → dolce-vita → `GET /site/resolve`.

![[site-domains#Sequence-диаграмма]]

### health

![[health#Sequence-диаграмма]]
