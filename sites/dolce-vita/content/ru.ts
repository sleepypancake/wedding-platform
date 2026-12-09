import type { SiteContent } from './types';

// Тексты вымышленные (пара «Алина и Максим», площадка «Вилла Лаго»): настоящие подставляет владелица.
export const ru: SiteContent = {
  meta: {
    title: 'Алина и Максим — приглашение на свадьбу',
    description: 'Приглашение на свадьбу Алины и Максима: программа дня, место и дресс-код.',
  },
  languageLabel: 'Язык',
  nav: {
    label: 'Разделы страницы',
    start: 'Начало',
    schedule: 'Программа',
    location: 'Место',
    dressCode: 'Дресс-код',
    photos: 'Фото',
  },
  welcome: {
    eyebrow: 'UN GIORNO SPECIALE',
    nameFirst: 'Алина',
    nameSecond: 'и Максим',
    taglineFirst: 'Одно лето. Одна любовь.',
    taglineSecond: 'И вы рядом.',
  },
  countdown: {
    days: { one: 'день', few: 'дня', many: 'дней', other: 'дня' },
    hours: { one: 'час', few: 'часа', many: 'часов', other: 'часа' },
  },
  schedule: {
    eyebrow: '01 / IL PROGRAMMA',
    title: 'День, который мы запомним',
    intro: 'От первого бокала до последнего танца. Наслаждаемся каждой минутой.',
    items: [
      {
        time: '15:30',
        title: 'Welcome aperitivo',
        text: 'Встречаем гостей, лёгкие закуски, лимонад, просекко, живая музыка',
      },
      {
        time: '16:00',
        title: 'Wedding ceremony',
        text: 'Официальная церемония в церкви на берегу озера',
      },
      {
        time: '16:30',
        title: 'Champagne & congratulations',
        text: 'Поздравления, фотографии с молодожёнами',
      },
      {
        time: '17:30',
        title: 'Italian garden dinner',
        text: 'Начало праздничного ужина на террасе',
      },
      {
        time: '19:30',
        title: 'First dance',
        text: 'Первый танец, после которого начинается вечеринка',
      },
      { time: '20:00', title: 'Dolce vita party', text: 'Танцы, музыка, коктейли' },
      { time: '21:30', title: 'Wedding cake', text: 'Сладкий момент нашего вечера' },
      {
        time: '23:00',
        title: 'Finale',
        text: 'Обнимаемся и смотрим торжественный фейерверк в завершение вечера',
      },
    ],
  },
  location: {
    eyebrow: '02 / IL LUOGO',
    title: 'Место проведения',
    subtitle: 'Церковь у озера, тёплый вечер и самый длинный ужин',
    venue: {
      before: 'Встречаемся на вилле ',
      link: 'Вилла Лаго',
      after:
        ', затем отправляемся в церковь для церемонии и возвращаемся на виллу для совместного празднования',
    },
    routes: [
      'Как добраться, если вы присоединитесь сами',
      'Если вы выезжаете из города, трансфер отправляется в 14:30',
    ],
    routeButton: 'Построить маршрут',
    stay: {
      title: 'Где остановиться',
      text: 'Номера на вилле мы забронировали по особой цене — напишите нам, и мы поможем с выбором. ',
      link: 'Забронировать номер',
    },
  },
  dressCode: {
    eyebrow: '03 / LO STILE',
    title: 'Dress code',
    subtitle: 'Цвета итальянского лета',
    text: 'На один вечер мы попробуем воссоздать итальянский вечер на озере. Вечером может быть прохладно — захватите тёплый слой одежды',
    forHer: 'Вдохновение для неё',
    forHim: 'Вдохновение для него',
    wishesTitle: 'Пожелания',
    wishes:
      'Мы будем рады цветам и тёплым словам. Вместо подарков можно просто принести хорошее настроение и фото на память.',
    closingFirst: 'Главное — ваше настроение.',
    closingSecond: 'Остальное сложится само.',
  },
  finale: {
    tagline: 'Ci vediamo',
    taglineSecond: 'alla nostra festa!',
    signoffFirst: 'С любовью,',
    signoffSecond: 'Алина и Максим',
    brand: 'LA DOLCE VITA',
  },
};
