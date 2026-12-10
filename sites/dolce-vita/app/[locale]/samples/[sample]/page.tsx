import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SitePage } from '@/components/site/site-page';
import { isSiteLocale } from '@/content';
import { parseSample } from '@/content/fixtures';
import { sampleSiteData } from '@/lib/site-data';

// Варианты образца для проверки вёрстки: /ru/samples/e12-p3-dgrid-w6 — 12 событий, 3 точки,
// дресс-код с сеткой фото, 6 пожеланий. Только в режиме образца (CONTENT_SOURCE=fixtures) и в
// `next dev`: в боевой сборке маршрута нет (404).
export const dynamic = 'force-dynamic';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function SamplePage({
  params,
}: {
  params: Promise<{ locale: string; sample: string }>;
}) {
  const { locale, sample } = await params;
  const spec = parseSample(sample);
  const enabled =
    process.env.CONTENT_SOURCE === 'fixtures' || process.env.NODE_ENV === 'development';
  if (!enabled || !isSiteLocale(locale) || !spec) notFound();
  return <SitePage data={sampleSiteData(locale, spec)} />;
}
