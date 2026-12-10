import type { ReactNode } from 'react';
import { Document } from '@/components/document';
import { siteConfig } from '@/site.config';

// Адрес `/` — основной язык; страница сама переходит на язык гостя (LocaleResolver)
export default function SiteLayout({ children }: { children: ReactNode }) {
  return <Document lang={siteConfig.mainLocale}>{children}</Document>;
}
