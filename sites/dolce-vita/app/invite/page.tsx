import type { Metadata } from 'next';
import { connection } from 'next/server';
import { LocaleResolver } from '@/components/site/locale-resolver';
import { SitePage } from '@/components/site/site-page';
import { SoonPage } from '@/components/site/soon-page';
import { pageStateFor } from '@/lib/content-source';
import { requireFeature } from '@/lib/features';
import { siteMetadata, soonMetadata } from '@/lib/site-metadata';
import { siteConfig } from '@/site.config';

// Личная ссылка без языка: `/invite#<токен>` (ADR-01 rsvp-site). Та же главная, что и `/`, а блок
// RSVP читает токен из фрагмента и прокручивается к себе. Адрес ссылки из API не меняется.
export async function generateMetadata(): Promise<Metadata> {
  requireFeature('rsvp');
  await connection();
  const state = await pageStateFor(null);
  // как у главной: без индексации и без Referer — личная ссылка не утекает дальше
  return state.kind === 'page' ? siteMetadata(state.data) : soonMetadata(siteConfig.mainLocale);
}

export default async function InvitePage() {
  requireFeature('rsvp');
  await connection();
  const state = await pageStateFor(null);
  if (state.kind !== 'page') {
    return <SoonPage locale={state.kind === 'soon' ? state.locale : siteConfig.mainLocale} />;
  }
  return (
    <>
      <LocaleResolver locales={state.data.locales} main={state.data.locale} suffix="/invite" />
      <SitePage data={state.data} invite />
    </>
  );
}
