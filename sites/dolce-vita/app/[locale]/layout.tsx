import type { ReactNode } from 'react';
import { Document } from '@/components/document';
import { isSiteLocale } from '@/content';
import { inviteMetadata } from '@/lib/invite/metadata';
import { siteConfig } from '@/site.config';

// Метаданные для страниц приглашения и галереи; страница-приглашение задаёт свои
export const metadata = inviteMetadata;

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <Document lang={isSiteLocale(locale) ? locale : siteConfig.mainLocale}>{children}</Document>
  );
}
