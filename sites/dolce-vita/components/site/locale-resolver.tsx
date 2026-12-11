'use client';

import { useEffect } from 'react';
import { browserLanguages, pickLocale, readChosenLocale } from '@wedding/site-kit';
import { siteConfig, type SiteLocale } from '@/site.config';

const replaceLocation = (path: string) => window.location.replace(path);

// Страница `/` отдаёт основной язык; здесь гость, у которого есть выбор на устройстве или язык
// браузера иной, переходит на нужный (ADR-04). Без JavaScript он остаётся на основном языке.
// `navigate` заменяется в тестах; переход не пишется в историю браузера.
// Выбор — только среди языков, на которых у свадьбы есть наполнение (план site-content).
export function LocaleResolver({
  navigate = replaceLocation,
  locales = siteConfig.locales,
  main = siteConfig.mainLocale,
  suffix = '',
}: {
  navigate?: (path: string) => void;
  locales?: readonly SiteLocale[];
  // язык, который уже показан на `/`
  main?: SiteLocale;
  // личная ссылка: `/invite` → `/<язык>/invite` вместе с фрагментом-токеном (ADR-01 rsvp-site)
  suffix?: '' | '/invite';
}) {
  useEffect(() => {
    let chosen: string | null = null;
    try {
      chosen = readChosenLocale(window.localStorage);
    } catch {
      // хранилище запрещено: выбор гостя неизвестен
    }
    const target = pickLocale({
      supported: locales,
      chosen,
      browser: browserLanguages(window.navigator),
      fallback: main,
    });
    // фрагмент уходит дальше только на странице личной ссылки: там это токен приглашения
    if (target !== main) navigate(`/${target}${suffix}${suffix ? window.location.hash : ''}`);
  }, [navigate, locales, main, suffix]);

  return null;
}
