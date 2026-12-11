import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { SitePage } from '@/components/site/site-page';
import { SoonPage } from '@/components/site/soon-page';
import { isSiteLocale } from '@/content';
import { pageStateFor } from '@/lib/content-source';
import { requireFeature } from '@/lib/features';
import { siteMetadata, soonMetadata } from '@/lib/site-metadata';

// Личная ссылка на языке: `/<язык>/invite#<токен>` (ADR-01 rsvp-site) — главная этого языка
// с блоком RSVP, который прокручивается к себе.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  requireFeature('rsvp');
  const { locale } = await params;
  if (!isSiteLocale(locale)) return {};
  await connection();
  const state = await pageStateFor(locale);
  // как у главной: без индексации и без Referer — личная ссылка не утекает дальше
  return state.kind === 'page' ? siteMetadata(state.data) : soonMetadata(locale);
}

export default async function LocaleInvitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  requireFeature('rsvp');
  const { locale } = await params;
  if (!isSiteLocale(locale)) notFound();
  await connection();
  const state = await pageStateFor(locale);
  if (state.kind === 'missing') notFound();
  if (state.kind === 'soon') return <SoonPage locale={state.locale} />;
  return <SitePage data={state.data} invite />;
}
