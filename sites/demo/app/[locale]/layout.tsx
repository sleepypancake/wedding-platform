import type { ReactNode } from 'react';
import { Document } from '@/components/document';
import { inviteMetadata } from '@/lib/invite/metadata';
import { isSiteLocale } from '@/lib/invite/messages';

export const metadata = inviteMetadata;

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // неизвестный язык в адресе страница заменит на подходящий (ADR-05)
  return <Document lang={isSiteLocale(locale) ? locale : 'ru'}>{children}</Document>;
}
