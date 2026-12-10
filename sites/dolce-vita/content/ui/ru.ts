import type { SiteUi } from './types';

export const ru: SiteUi = {
  languageLabel: 'Язык',
  nav: {
    label: 'Разделы страницы',
    start: 'Начало',
    schedule: 'Программа',
    location: 'Место',
    dressCode: 'Дресс-код',
    wishes: 'Пожелания',
    photos: 'Фото',
  },
  and: 'и',
  metaTitle: (names) => `${names} — приглашение на свадьбу`,
  metaDescription: (names) => `Приглашение на свадьбу: ${names}. Программа дня, место и дресс-код.`,
  welcome: { eyebrow: 'UN GIORNO SPECIALE' },
  countdown: {
    days: { one: 'день', few: 'дня', many: 'дней', other: 'дня' },
    hours: { one: 'час', few: 'часа', many: 'часов', other: 'часа' },
  },
  schedule: { title: 'День, который мы запомним' },
  location: { title: 'Место проведения', mapButton: 'На карте', routeButton: 'Маршрут' },
  dressCode: {
    title: 'Dress code',
    forHer: 'Вдохновение для неё',
    forHim: 'Вдохновение для него',
    paletteAlt: 'Палитра',
    forHerAlt: (n) => `Референс для неё, ${n}`,
    forHimAlt: (n) => `Референс для него, ${n}`,
  },
  wishes: { title: 'Пожелания' },
  closing: { first: 'Главное — ваше настроение.', second: 'Остальное сложится само.' },
  finale: {
    tagline: 'Ci vediamo',
    taglineSecond: 'alla nostra festa!',
    signoff: 'С любовью,',
    brand: 'LA DOLCE VITA',
  },
  badges: { sample: 'Образец текстов', preview: 'Предпросмотр черновика' },
  soon: { title: 'Сайт скоро откроется', text: 'Мы готовим приглашение. Загляните чуть позже.' },
  previewExpired: {
    title: 'Ссылка устарела',
    text: 'Предпросмотр открывается на 15 минут. Откройте его из админки ещё раз.',
  },
};
