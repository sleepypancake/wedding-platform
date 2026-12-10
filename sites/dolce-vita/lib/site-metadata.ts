import type { Metadata } from 'next';
import { uiFor } from '@/content/ui';
import { coupleNames } from '@/lib/sections';
import type { SiteData } from '@/lib/site-data';
import type { SiteLocale } from '@/site.config';

// Заголовок и описание — из раздела «Страница», иначе собираются из имён (ADR-01 site-content).
// Образец и предпросмотр поисковикам не показываются (ADR-04); тестовый сайт — тоже.
export function siteMetadata(data: SiteData): Metadata {
  const ui = uiFor(data.locale);
  const names = coupleNames(data.content, ui);
  const { meta } = data.content;
  return {
    title: meta.title || ui.metaTitle(names),
    description: meta.description || ui.metaDescription(names),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

// «Сайт скоро откроется»: без личных данных
export function soonMetadata(locale: SiteLocale): Metadata {
  return {
    title: uiFor(locale).soon.title,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}
