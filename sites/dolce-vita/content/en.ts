import type { SiteContent } from './types';

// Тексты вымышленные (пара «Алина и Максим» — Alina and Maxim, площадка «Вилла Лаго»).
export const en: SiteContent = {
  meta: {
    title: 'Alina & Maxim — wedding invitation',
    description:
      "Alina and Maxim's wedding invitation: the schedule, the place and the dress code.",
  },
  languageLabel: 'Language',
  nav: {
    label: 'Page sections',
    start: 'Home',
    schedule: 'Schedule',
    location: 'Venue',
    dressCode: 'Dress code',
    photos: 'Photos',
  },
  welcome: {
    eyebrow: 'UN GIORNO SPECIALE',
    nameFirst: 'Alina',
    nameSecond: '& Maxim',
    taglineFirst: 'One summer. One love.',
    taglineSecond: 'And you by our side.',
  },
  countdown: {
    days: { one: 'day', few: 'days', many: 'days', other: 'days' },
    hours: { one: 'hour', few: 'hours', many: 'hours', other: 'hours' },
  },
  schedule: {
    eyebrow: '01 / IL PROGRAMMA',
    title: 'A day to remember',
    intro: 'From the first toast to the last dance. We enjoy every minute.',
    items: [
      {
        time: '15:30',
        title: 'Welcome aperitivo',
        text: 'We greet our guests: light bites, lemonade, prosecco, live music',
      },
      {
        time: '16:00',
        title: 'Wedding ceremony',
        text: 'The official ceremony in the church on the lake shore',
      },
      {
        time: '16:30',
        title: 'Champagne & congratulations',
        text: 'Congratulations and photos with the newlyweds',
      },
      {
        time: '17:30',
        title: 'Italian garden dinner',
        text: 'The festive dinner begins on the terrace',
      },
      {
        time: '19:30',
        title: 'First dance',
        text: 'Our first dance, and then the party begins',
      },
      { time: '20:00', title: 'Dolce vita party', text: 'Dancing, music, cocktails' },
      { time: '21:30', title: 'Wedding cake', text: 'The sweet moment of our evening' },
      {
        time: '23:00',
        title: 'Finale',
        text: 'We hug and watch a festive firework to end the evening',
      },
    ],
  },
  location: {
    eyebrow: '02 / IL LUOGO',
    title: 'The venue',
    subtitle: 'A church by the lake, a warm evening and the longest dinner',
    venue: {
      before: 'We meet at the villa, ',
      link: 'Villa Lago',
      after:
        ', then head to the church for the ceremony and come back to the villa to celebrate together',
    },
    routes: [
      'How to get there if you join on your own',
      'If you leave from the city, the transfer departs at 14:30',
    ],
    routeButton: 'Get directions',
    stay: {
      title: 'Where to stay',
      text: 'We have booked rooms at the villa at a special price — write to us and we will help you choose. ',
      link: 'Book a room',
    },
  },
  dressCode: {
    eyebrow: '03 / LO STILE',
    title: 'Dress code',
    subtitle: 'Colours of the Italian summer',
    text: 'For one evening we will try to recreate an Italian evening by the lake. It may get cool later — bring a warm layer',
    forHer: 'Inspiration for her',
    forHim: 'Inspiration for him',
    wishesTitle: 'Wishes',
    wishes:
      'We would love flowers and warm words. Instead of gifts, simply bring a good mood and photos to remember the day.',
    closingFirst: 'What matters is your mood.',
    closingSecond: 'The rest will fall into place.',
  },
  finale: {
    tagline: 'Ci vediamo',
    taglineSecond: 'alla nostra festa!',
    signoffFirst: 'With love,',
    signoffSecond: 'Alina & Maxim',
    brand: 'LA DOLCE VITA',
  },
};
