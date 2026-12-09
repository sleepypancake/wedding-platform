// Форма текстов сайта (ADR-04): все языки обязаны содержать одни и те же поля, а списки —
// одинаковое число элементов; это проверяют TypeScript и content/content.test.ts.

// Падежные формы для числа: Intl.PluralRules выбирает нужную, `other` — запасная
export interface PluralForms {
  one: string;
  few: string;
  many: string;
  other: string;
}

export interface ScheduleItemText {
  time: string;
  title: string;
  text: string;
}

export interface SiteContent {
  meta: { title: string; description: string };
  // подпись переключателя языка для программ чтения
  languageLabel: string;
  nav: {
    label: string;
    start: string;
    schedule: string;
    location: string;
    dressCode: string;
    photos: string;
  };
  welcome: {
    eyebrow: string;
    nameFirst: string;
    nameSecond: string;
    taglineFirst: string;
    taglineSecond: string;
  };
  // «176 дней 12 часов»
  countdown: { days: PluralForms; hours: PluralForms };
  schedule: {
    eyebrow: string;
    title: string;
    intro: string;
    // картинки идут по номеру строки
    items: readonly ScheduleItemText[];
  };
  location: {
    eyebrow: string;
    title: string;
    subtitle: string;
    venue: { before: string; link: string; after: string };
    routes: readonly [string, string];
    routeButton: string;
    stay: { title: string; text: string; link: string };
  };
  dressCode: {
    eyebrow: string;
    title: string;
    subtitle: string;
    text: string;
    forHer: string;
    forHim: string;
    wishesTitle: string;
    wishes: string;
    closingFirst: string;
    closingSecond: string;
  };
  finale: {
    tagline: string;
    taglineSecond: string;
    signoffFirst: string;
    signoffSecond: string;
    brand: string;
  };
}
