import type { SiteLocale } from '@/site.config';

// Адрес страницы языка: в предпросмотре — тот же черновик на другом языке, по личной ссылке —
// /<язык>/invite (токен живёт в sessionStorage вкладки, блок RSVP снова прокрутится к себе).
// Отдельный файл: его берёт клиентский переключатель языка, без схем и образца.
export function localeHref(locale: SiteLocale, previewKey?: string, invite = false): string {
  if (previewKey) return `/preview?lang=${locale}&key=${encodeURIComponent(previewKey)}`;
  return invite ? `/${locale}/invite` : `/${locale}`;
}
