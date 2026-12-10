import type { SiteLocale } from '@/site.config';

// Адрес страницы языка: в предпросмотре — тот же черновик на другом языке.
// Отдельный файл: его берёт клиентский переключатель языка, без схем и образца.
export const localeHref = (locale: SiteLocale, previewKey?: string): string =>
  previewKey ? `/preview?lang=${locale}&key=${encodeURIComponent(previewKey)}` : `/${locale}`;
