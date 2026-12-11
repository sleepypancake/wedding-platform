/* eslint-disable @next/next/no-img-element -- готовые статичные файлы в public/art (ADR-05) */

import { uiFor } from '@/content/ui';
import type { SiteLocale } from '@/site.config';

// Заглушка без личных данных (ADR-04 site-content): сайт ещё не опубликован, API недоступен без
// удачной версии, ссылка предпросмотра устарела или по адресу нет сайта (ADR-02 site-domains).
// Только герб и общая фраза.
export function SoonPage({
  locale,
  variant = 'soon',
}: {
  locale: SiteLocale;
  variant?: 'soon' | 'previewExpired' | 'siteNotFound';
}) {
  const text = uiFor(locale)[variant];
  return (
    <main className="soon">
      <img
        className="soon-crest"
        src="/art/crest-245.webp"
        width={245}
        height={254}
        alt=""
        decoding="async"
      />
      <h1 className="title">{text.title}</h1>
      <p className="body-text">{text.text}</p>
    </main>
  );
}
