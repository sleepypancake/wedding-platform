// Настройка сайта (ADR-02): что на нём есть. Файл читают страницы, маршруты, ссылки и тесты.
// Менять — правкой файла и пересборкой (`pnpm build`), а не окружением.
export const siteConfig = {
  // языки сайта; должны совпадать со списком языков свадьбы в API (сверка вручную)
  locales: ['ru', 'en', 'hy'],
  // основной язык: его получает гость без выбора и без подходящего языка браузера
  mainLocale: 'ru',
  // «часть есть на сайте»; выключенная часть закрыта полностью (404, без обращений к API)
  features: {
    // блок «Вы будете с нами?» на главной и ссылки /invite: ответ гостя по личной ссылке
    rsvp: true,
    // галерея /gallery, фото от гостей, файлы /media
    gallery: false,
  },
} as const;

export type SiteLocale = (typeof siteConfig.locales)[number];
export type FeatureName = keyof typeof siteConfig.features;
