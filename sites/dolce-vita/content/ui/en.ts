import type { SiteUi } from './types';

export const en: SiteUi = {
  languageLabel: 'Language',
  nav: {
    label: 'Page sections',
    start: 'Home',
    schedule: 'Schedule',
    location: 'Venue',
    dressCode: 'Dress code',
    wishes: 'Wishes',
    photos: 'Photos',
  },
  and: '&',
  metaTitle: (names) => `${names} — wedding invitation`,
  metaDescription: (names) =>
    `Wedding invitation from ${names}: the schedule, the place and the dress code.`,
  welcome: { eyebrow: 'UN GIORNO SPECIALE' },
  countdown: {
    days: { one: 'day', few: 'days', many: 'days', other: 'days' },
    hours: { one: 'hour', few: 'hours', many: 'hours', other: 'hours' },
  },
  schedule: { title: 'A day to remember' },
  location: { title: 'The venue', mapButton: 'On the map', routeButton: 'Directions' },
  dressCode: {
    title: 'Dress code',
    forHer: 'Inspiration for her',
    forHim: 'Inspiration for him',
    paletteAlt: 'Colour palette',
    forHerAlt: (n) => `Inspiration for her, ${n}`,
    forHimAlt: (n) => `Inspiration for him, ${n}`,
  },
  wishes: { title: 'Wishes' },
  closing: { first: 'What matters is your mood.', second: 'The rest will fall into place.' },
  finale: {
    tagline: 'Ci vediamo',
    taglineSecond: 'alla nostra festa!',
    signoff: 'With love,',
    brand: 'LA DOLCE VITA',
  },
  badges: { sample: 'Sample text', preview: 'Draft preview' },
  soon: { title: 'Coming soon', text: 'We are preparing the invitation. Please check back later.' },
  previewExpired: {
    title: 'This link has expired',
    text: 'A preview link works for 15 minutes. Open the preview from the admin panel again.',
  },
};
