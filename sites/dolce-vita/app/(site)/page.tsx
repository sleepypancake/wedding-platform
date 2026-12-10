import { LocaleResolver } from '@/components/site/locale-resolver';
import { SitePage } from '@/components/site/site-page';
import { siteMetadata } from '@/lib/site-metadata';
import { siteConfig } from '@/site.config';

export const metadata = siteMetadata(siteConfig.mainLocale);

export default function HomePage() {
  return (
    <>
      <LocaleResolver />
      <SitePage locale={siteConfig.mainLocale} />
    </>
  );
}
