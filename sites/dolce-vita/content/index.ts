import { siteConfig, type SiteLocale } from '@/site.config';
import { en } from './en';
import { hy } from './hy';
import { ru } from './ru';
import type { SiteContent } from './types';

export type { SiteContent } from './types';
export { event } from './event';

const CONTENT: Record<SiteLocale, SiteContent> = { ru, en, hy };

// Названия языков на них самих (для переключателя)
export const LOCALE_LABELS: Record<SiteLocale, string> = {
  ru: 'Русский',
  en: 'English',
  hy: 'Հայերեն',
};

export const isSiteLocale = (value: string): value is SiteLocale =>
  (siteConfig.locales as readonly string[]).includes(value);

export const contentFor = (locale: SiteLocale): SiteContent => CONTENT[locale];
