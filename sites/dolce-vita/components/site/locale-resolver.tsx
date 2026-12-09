'use client';

import { useEffect } from 'react';
import { browserLanguages, pickLocale, readChosenLocale } from '@wedding/site-kit';
import { siteConfig } from '@/site.config';

const replaceLocation = (path: string) => window.location.replace(path);

// Страница `/` отдаёт основной язык; здесь гость, у которого есть выбор на устройстве или язык
// браузера иной, переходит на нужный (ADR-04). Без JavaScript он остаётся на основном языке.
// `navigate` заменяется в тестах; переход не пишется в историю браузера.
export function LocaleResolver({
  navigate = replaceLocation,
}: {
  navigate?: (path: string) => void;
}) {
  useEffect(() => {
    let chosen: string | null = null;
    try {
      chosen = readChosenLocale(window.localStorage);
    } catch {
      // хранилище запрещено: выбор гостя неизвестен
    }
    const target = pickLocale({
      supported: siteConfig.locales,
      chosen,
      browser: browserLanguages(window.navigator),
      fallback: siteConfig.mainLocale,
    });
    if (target !== siteConfig.mainLocale) navigate(`/${target}`);
  }, [navigate]);

  return null;
}
