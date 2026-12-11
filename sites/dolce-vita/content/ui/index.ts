import { siteConfig, type SiteLocale } from '@/site.config';
import { en } from './en';
import { hy } from './hy';
import { ru } from './ru';
import type { SiteUi } from './types';

export type { PluralForms, RsvpProblem, RsvpSubmitFailure, RsvpUi, SiteUi } from './types';
export { EYEBROWS } from './types';

const UI: Record<SiteLocale, SiteUi> = { ru, en, hy };

// Названия языков на них самих (для переключателя)
export const LOCALE_LABELS: Record<SiteLocale, string> = {
  ru: 'Русский',
  en: 'English',
  hy: 'Հայերեն',
};

export const isSiteLocale = (value: string): value is SiteLocale =>
  (siteConfig.locales as readonly string[]).includes(value);

export const uiFor = (locale: SiteLocale): SiteUi => UI[locale];
