'use client';

import { saveChosenLocale } from '@wedding/site-kit';
import { LOCALE_LABELS } from '@/content/ui';
import { localeHref } from '@/lib/locale-href';
import type { SiteLocale } from '@/site.config';

// Переключатель языка — обычные ссылки: работают без JavaScript и открываются в новой вкладке;
// по нажатию выбор запоминается на устройстве (ADR-04). На телефоне — строка RU · EN · HY
// в левом верхнем углу, на компьютере — полные названия справа.
export function LanguageSwitcher({
  current,
  locales,
  label,
  previewKey,
  invite = false,
}: {
  current: SiteLocale;
  // языки, на которых у свадьбы есть наполнение
  locales: readonly SiteLocale[];
  label: string;
  previewKey?: string;
  invite?: boolean;
}) {
  return (
    <nav className="langs" aria-label={label}>
      {locales.map((locale) => (
        <a
          key={locale}
          href={localeHref(locale, previewKey, invite)}
          hrefLang={locale}
          lang={locale}
          aria-current={locale === current ? 'page' : undefined}
          onClick={() => {
            try {
              saveChosenLocale(window.localStorage, locale);
            } catch {
              // хранилище запрещено настройками браузера: ссылка всё равно сработает
            }
          }}
        >
          {/* на телефоне видна короткая запись (RU), она входит в имя ссылки вместе с названием языка
              (WCAG 2.5.3); на компьютере короткая запись скрыта */}
          <span className="lang-short">{locale.toUpperCase()}</span>{' '}
          <span className="lang-full">{LOCALE_LABELS[locale]}</span>
        </a>
      ))}
    </nav>
  );
}
