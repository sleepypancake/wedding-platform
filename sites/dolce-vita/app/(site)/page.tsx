import type { Metadata } from 'next';
import { connection } from 'next/server';
import { LocaleResolver } from '@/components/site/locale-resolver';
import { SitePage } from '@/components/site/site-page';
import { SoonPage } from '@/components/site/soon-page';
import { pageStateFor } from '@/lib/content-source';
import { siteMetadata, soonMetadata } from '@/lib/site-metadata';
import { siteConfig } from '@/site.config';

// `/` — основной язык наполнения; гость с другим языком переходит на свой (LocaleResolver)
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const state = await pageStateFor(null);
  return state.kind === 'page' ? siteMetadata(state.data) : soonMetadata(siteConfig.mainLocale);
}

export default async function HomePage() {
  await connection();
  const state = await pageStateFor(null);
  if (state.kind !== 'page') {
    return <SoonPage locale={state.kind === 'soon' ? state.locale : siteConfig.mainLocale} />;
  }
  return (
    <>
      <LocaleResolver locales={state.data.locales} main={state.data.locale} />
      <SitePage data={state.data} />
    </>
  );
}
