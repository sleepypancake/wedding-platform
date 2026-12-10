import type { SiteUi } from './types';

// ЧЕРНОВОЙ перевод: армянский текст ждёт проверки человеком, знающим язык (ADR-04 тестового сайта)
export const hy: SiteUi = {
  languageLabel: 'Լեզու',
  nav: {
    label: 'Էջի բաժիններ',
    start: 'Սկիզբ',
    schedule: 'Ծրագիր',
    location: 'Վայր',
    dressCode: 'Հագուստի կոդ',
    wishes: 'Մաղթանքներ',
    photos: 'Լուսանկարներ',
  },
  and: 'և',
  metaTitle: (names) => `${names} — հարսանեկան հրավեր`,
  metaDescription: (names) => `${names}՝ հարսանեկան հրավեր։ Օրվա ծրագիրը, վայրը և հագուստի կոդը։`,
  welcome: { eyebrow: 'UN GIORNO SPECIALE' },
  countdown: {
    days: { one: 'օր', few: 'օր', many: 'օր', other: 'օր' },
    hours: { one: 'ժամ', few: 'ժամ', many: 'ժամ', other: 'ժամ' },
  },
  schedule: { title: 'Օրը, որը կհիշենք' },
  location: { title: 'Տոնի վայրը', mapButton: 'Քարտեզում', routeButton: 'Երթուղի' },
  dressCode: {
    title: 'Հագուստի կոդ',
    forHer: 'Ոգեշնչում կանանց համար',
    forHim: 'Ոգեշնչում տղամարդկանց համար',
    paletteAlt: 'Գունապնակ',
    forHerAlt: (n) => `Ոգեշնչում կանանց համար, ${n}`,
    forHimAlt: (n) => `Ոգեշնչում տղամարդկանց համար, ${n}`,
  },
  wishes: { title: 'Մաղթանքներ' },
  closing: { first: 'Գլխավորը ձեր տրամադրությունն է։', second: 'Մնացածը ինքնըստինքյան կստացվի։' },
  finale: {
    tagline: 'Ci vediamo',
    taglineSecond: 'alla nostra festa!',
    signoff: 'Սիրով՝',
    brand: 'LA DOLCE VITA',
  },
  badges: { sample: 'Տեքստերի նմուշ', preview: 'Սևագրի նախադիտում' },
  soon: { title: 'Կայքը շուտով կբացվի', text: 'Պատրաստում ենք հրավերը։ Այցելեք մի փոքր ուշ։' },
  previewExpired: {
    title: 'Հղումը հնացել է',
    text: 'Նախադիտումը բացվում է 15 րոպեով։ Կրկին բացեք այն ադմինիստրատորի վահանակից։',
  },
};
