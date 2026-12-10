import type { Metadata } from 'next';
import { contentFor } from '@/content';
import type { SiteLocale } from '@/site.config';

// Тестовый сайт: поисковикам и предпросмотру ссылок он не нужен (ADR-04)
export function siteMetadata(locale: SiteLocale): Metadata {
  const { title, description } = contentFor(locale).meta;
  return {
    title,
    description,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}
