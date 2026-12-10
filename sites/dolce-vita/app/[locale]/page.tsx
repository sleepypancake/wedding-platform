import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SitePage } from '@/components/site/site-page';
import { isSiteLocale } from '@/content';
import { siteMetadata } from '@/lib/site-metadata';
import { siteConfig } from '@/site.config';

// Страницы статичные: `/ru`, `/en`, `/hy`; любой другой язык — 404 (ADR-04)
export const dynamicParams = false;

export const generateStaticParams = () => siteConfig.locales.map((locale) => ({ locale }));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return isSiteLocale(locale) ? siteMetadata(locale) : {};
}

export default async function LocalePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isSiteLocale(locale)) notFound();
  return <SitePage locale={locale} />;
}
