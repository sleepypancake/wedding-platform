import type { Metadata } from 'next';
import { connection } from 'next/server';
import { SitePage } from '@/components/site/site-page';
import { SoonPage } from '@/components/site/soon-page';
import { isSiteLocale } from '@/content';
import {
  currentWeddingId,
  isPreviewKey,
  loadPreview,
  mainLocaleOf,
  responseLocales,
  siteDataFrom,
} from '@/lib/content-source';
import { siteConfig } from '@/site.config';

// Предпросмотр черновика (ADR-04 site-content): /preview?key=…&lang=en. Ключ выдаёт админка на
// 15 минут; страница без кэша, не для поисковиков, с плашкой «Предпросмотр». Ключ в логи не пишется.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function PreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const params = await searchParams;
  const key = first(params.key);
  const lang = first(params.lang);
  const asked = lang && isSiteLocale(lang) ? lang : null;

  const loaded = isPreviewKey(key)
    ? await loadPreview(key, { weddingId: await currentWeddingId() })
    : { status: 'expired' as const };
  if (loaded.status !== 'ok') {
    return <SoonPage locale={asked ?? siteConfig.mainLocale} variant="previewExpired" />;
  }
  const locales = responseLocales(loaded.response);
  const locale = asked && locales.includes(asked) ? asked : mainLocaleOf(locales);
  const data = locale ? siteDataFrom(loaded.response, locale, 'preview', key) : null;
  if (!data) return <SoonPage locale={siteConfig.mainLocale} variant="previewExpired" />;
  return <SitePage data={data} />;
}
