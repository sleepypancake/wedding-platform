import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { SitePage } from '@/components/site/site-page';
import { SoonPage } from '@/components/site/soon-page';
import { isSiteLocale } from '@/content';
import { pageStateFor } from '@/lib/content-source';
import { siteMetadata, soonMetadata } from '@/lib/site-metadata';
import { siteConfig } from '@/site.config';

// `/ru`, `/en`, `/hy`; любой другой язык — 404. Страница собирается на запрос из кэша ответа
// API (ADR сессии 2026-12-10): сборке API не нужен, обновление — сбросом тега после публикации.
export const dynamicParams = false;

export const generateStaticParams = () => siteConfig.locales.map((locale) => ({ locale }));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSiteLocale(locale)) return {};
  await connection();
  const state = await pageStateFor(locale);
  if (state.kind === 'page') return siteMetadata(state.data);
  return soonMetadata(locale);
}

export default async function LocalePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isSiteLocale(locale)) notFound();
  await connection();
  const state = await pageStateFor(locale);
  if (state.kind === 'missing') notFound();
  if (state.kind === 'soon') return <SoonPage locale={state.locale} />;
  return <SitePage data={state.data} />;
}
