import type { SiteContentOf, SiteSchema } from './fields.js';

// Картинки событий из набора дизайна dolce-vita (ADR-01): файлы лежат на самом сайте
export const DOLCE_VITA_ILLUSTRATIONS = [
  { value: 'coupe', label: 'Бокал', preview: '/art/coupe.webp' },
  { value: 'rings', label: 'Кольца', preview: '/art/rings.webp' },
  { value: 'flutes', label: 'Шампанское', preview: '/art/flutes.webp' },
  { value: 'lemons', label: 'Лимоны', preview: '/art/lemons.webp' },
  { value: 'hydrangea', label: 'Гортензия', preview: '/art/hydrangea.webp' },
  { value: 'bow', label: 'Бант', preview: '/art/bow.webp' },
  { value: 'cake', label: 'Торт', preview: '/art/cake.webp' },
  { value: 'bouquet', label: 'Букет', preview: '/art/bouquet.webp' },
  { value: 'glasses', label: 'Бокалы', preview: '/art/glasses.webp' },
] as const;

// Разделы и наполнение сайта dolce-vita (ADR-01 плана site-content). Заголовки разделов,
// подписи интерфейса и финальные строки — в коде сайта, здесь только то, что правит пара.
export const dolceVitaSchema = {
  key: 'dolce-vita',
  label: 'La Dolce Vita',
  locales: ['ru', 'en', 'hy'],
  sections: [
    {
      key: 'welcome',
      label: 'Приветствие',
      hint: 'Первый экран: имена, дата свадьбы и девиз',
      fields: [
        {
          key: 'nameFirst',
          kind: 'text',
          label: 'Первое имя',
          hint: 'Крупно на первом экране и в подписи «С любовью»',
          max: 40,
          required: true,
        },
        {
          key: 'nameSecond',
          kind: 'text',
          label: 'Второе имя',
          hint: 'Союз «и» сайт добавит сам',
          max: 40,
          required: true,
        },
        {
          key: 'taglineFirst',
          kind: 'text',
          label: 'Девиз, первая строка',
          hint: 'Внизу первого экрана',
          max: 60,
        },
        { key: 'taglineSecond', kind: 'text', label: 'Девиз, вторая строка', max: 60 },
      ],
    },
    {
      key: 'schedule',
      label: 'Расписание',
      hint: 'Программа дня: от 1 до 15 событий',
      fields: [
        {
          key: 'intro',
          kind: 'multiline',
          label: 'Вступление',
          hint: 'Под заголовком «День, который мы запомним»',
          max: 300,
        },
        {
          key: 'events',
          kind: 'repeat',
          label: 'События',
          itemLabel: 'событие',
          addLabel: 'Добавить событие',
          min: 1,
          max: 15,
          required: true,
          summary: ['time', 'title'],
          fields: [
            { key: 'time', kind: 'time', label: 'Время', required: true },
            { key: 'title', kind: 'text', label: 'Название', max: 60, required: true },
            { key: 'text', kind: 'multiline', label: 'Описание', max: 300 },
            {
              key: 'illustration',
              kind: 'choice',
              label: 'Картинка',
              hint: 'Из набора дизайна; можно без картинки',
              options: DOLCE_VITA_ILLUSTRATIONS,
            },
          ],
        },
      ],
    },
    {
      key: 'location',
      label: 'Место',
      hint: 'От 1 до 4 точек на карте, у каждой своё описание',
      fields: [
        {
          key: 'intro',
          kind: 'multiline',
          label: 'Вступление',
          hint: 'Крупная строка под заголовком «Место проведения»',
          max: 200,
        },
        {
          key: 'points',
          kind: 'repeat',
          label: 'Точки на карте',
          itemLabel: 'точку',
          addLabel: 'Добавить точку',
          min: 1,
          max: 4,
          required: true,
          summary: ['name'],
          fields: [
            { key: 'name', kind: 'text', label: 'Название', max: 80, required: true },
            { key: 'description', kind: 'multiline', label: 'Описание', max: 500 },
            { key: 'address', kind: 'text', label: 'Адрес', max: 200 },
            {
              key: 'mapUrl',
              kind: 'url',
              label: 'Ссылка на карту',
              hint: 'Кнопка «На карте»; ссылка из Яндекс или Google Карт',
            },
            { key: 'routeUrl', kind: 'url', label: 'Ссылка маршрута', hint: 'Кнопка «Маршрут»' },
            { key: 'photo', kind: 'image', label: 'Фото места', hint: 'По желанию' },
          ],
        },
      ],
    },
    {
      key: 'dressCode',
      label: 'Дресс-код',
      hint: 'Всё по желанию; пустой раздел на сайте не показывается',
      fields: [
        {
          key: 'mood',
          kind: 'text',
          label: 'Настроение',
          hint: 'Короткая строка: «Цвета итальянского лета»',
          max: 80,
        },
        { key: 'text', kind: 'multiline', label: 'Описание', max: 600 },
        { key: 'palette', kind: 'image', label: 'Фото палитры' },
        { key: 'forHer', kind: 'images', label: 'Референсы для неё', max: 6 },
        { key: 'forHim', kind: 'images', label: 'Референсы для него', max: 6 },
      ],
    },
    {
      key: 'wishes',
      label: 'Пожелания',
      hint: 'До 6 пожеланий гостям; пустой раздел на сайте не показывается',
      fields: [
        {
          key: 'items',
          kind: 'repeat',
          label: 'Пожелания',
          itemLabel: 'пожелание',
          addLabel: 'Добавить пожелание',
          min: 0,
          max: 6,
          summary: ['title', 'text'],
          fields: [
            { key: 'title', kind: 'text', label: 'Заголовок', hint: 'По желанию', max: 60 },
            { key: 'text', kind: 'multiline', label: 'Текст', max: 500, required: true },
          ],
        },
      ],
    },
    {
      key: 'meta',
      label: 'Страница',
      hint: 'Для поисковиков и превью ссылки в мессенджерах',
      fields: [
        {
          key: 'title',
          kind: 'text',
          label: 'Заголовок страницы',
          hint: 'Пусто — «Анна и Михаил — приглашение на свадьбу»',
          max: 120,
        },
        { key: 'description', kind: 'text', label: 'Описание', max: 300 },
      ],
    },
  ],
} as const satisfies SiteSchema;

export type DolceVitaContent = SiteContentOf<typeof dolceVitaSchema>;
export type DolceVitaIllustration = (typeof DOLCE_VITA_ILLUSTRATIONS)[number]['value'];
