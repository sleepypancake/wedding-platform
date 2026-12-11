import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { Document } from '@/components/document';
import { uiFor } from '@/content/ui';
import { localeFromHeader } from '@/lib/accept-language';

const requestLocale = async () => localeFromHeader((await headers()).get('accept-language'));

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: uiFor(await requestLocale()).siteNotFound.title,
    robots: { index: false, follow: false },
  };
}

// Адрес, по которому нет сайта (ADR-02 плана site-domains): свадьбы нет, язык — браузера гостя
export default async function UnknownSiteLayout({ children }: { children: ReactNode }) {
  return <Document lang={await requestLocale()}>{children}</Document>;
}
