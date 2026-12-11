import { pickLocale } from '@wedding/site-kit';
import { siteConfig, type SiteLocale } from '@/site.config';

// Языки из Accept-Language по порядку, без весов: «ru-RU,ru;q=0.9,en;q=0.8» → ru-RU, ru, en
export function acceptedLanguages(header: string | null): string[] {
  if (!header) return [];
  return header
    .split(',')
    .slice(0, 20)
    .map((part) => part.split(';')[0]!.trim())
    .filter((tag) => /^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$/.test(tag));
}

// Язык страницы без свадьбы («Сайт не найден»): язык браузера, иначе основной язык дизайна
export const localeFromHeader = (header: string | null): SiteLocale =>
  pickLocale({
    supported: siteConfig.locales,
    browser: acceptedLanguages(header),
    fallback: siteConfig.mainLocale,
  }) as SiteLocale;
