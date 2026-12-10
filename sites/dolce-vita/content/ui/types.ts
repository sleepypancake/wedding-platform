// Подписи интерфейса и заголовки разделов (ADR-01 плана site-content): часть дизайна, живут в
// коде на всех языках сайта. Наполнение свадьбы (имена, события, места) — в базе.

// Падежные формы для числа: Intl.PluralRules выбирает нужную, `other` — запасная
export interface PluralForms {
  one: string;
  few: string;
  many: string;
  other: string;
}

export interface SiteUi {
  // подпись переключателя языка для программ чтения
  languageLabel: string;
  nav: {
    label: string;
    start: string;
    schedule: string;
    location: string;
    dressCode: string;
    wishes: string;
    photos: string;
  };
  // союз между именами: «Анна и Михаил», «Anna & Mikhail»
  and: string;
  // заголовок и описание страницы, если пара их не задала
  metaTitle: (names: string) => string;
  metaDescription: (names: string) => string;
  welcome: { eyebrow: string };
  // «176 дней 12 часов»
  countdown: { days: PluralForms; hours: PluralForms };
  schedule: { title: string };
  location: { title: string; mapButton: string; routeButton: string };
  dressCode: {
    title: string;
    forHer: string;
    forHim: string;
    // подписи фото для программ чтения (ADR-07): «Референс для неё, 2»
    paletteAlt: string;
    forHerAlt: (n: number) => string;
    forHimAlt: (n: number) => string;
  };
  wishes: { title: string };
  closing: { first: string; second: string };
  finale: { tagline: string; taglineSecond: string; signoff: string; brand: string };
  // плашки режимов (ADR-04): образец текстов и предпросмотр черновика
  badges: { sample: string; preview: string };
  // страница без опубликованного наполнения (ADR-04)
  soon: { title: string; text: string };
  // ссылка предпросмотра устарела или неверна (ключ живёт 15 минут)
  previewExpired: { title: string; text: string };
}

// Надписи над заголовками разделов: «01 / IL PROGRAMMA» — номер ставит страница
export const EYEBROWS = {
  schedule: 'IL PROGRAMMA',
  location: 'IL LUOGO',
  dressCode: 'LO STILE',
  wishes: 'I DESIDERI',
} as const;
