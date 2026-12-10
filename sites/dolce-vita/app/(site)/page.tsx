import { LocaleResolver } from '@/components/site/locale-resolver';
import { SitePage } from '@/components/site/site-page';
import { siteMetadata } from '@/lib/site-metadata';
import { sampleSiteData } from '@/lib/site-data';
import { siteConfig } from '@/site.config';

// ВРЕМЕННО (этап 3 плана site-content): страница на образце; источник наполнения — этап 4
export const metadata = siteMetadata(sampleSiteData(siteConfig.mainLocale));

export default function HomePage() {
  return (
    <>
      <LocaleResolver />
      <SitePage data={sampleSiteData(siteConfig.mainLocale)} />
    </>
  );
}
