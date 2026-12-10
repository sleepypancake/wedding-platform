import { contentFor, event } from '@/content';
import { formatEventDate } from '@/lib/format';
import { isFeatureEnabled } from '@/lib/features';
import { siteConfig, type SiteLocale } from '@/site.config';
import { Decor } from './decor';
import { DressCode } from './dress-code';
import { Finale } from './finale';
import { Location } from './location';
import { Schedule } from './schedule';
import { SiteNav } from './site-nav';
import { Welcome } from './welcome';

// hreflang-ссылки на все языки сайта и на основной как запасной (ADR-04)
function AlternateLinks() {
  return (
    <>
      {siteConfig.locales.map((locale) => (
        <link key={locale} rel="alternate" hrefLang={locale} href={`/${locale}`} />
      ))}
      <link rel="alternate" hrefLang="x-default" href="/" />
    </>
  );
}

// Одна страница-приглашение на языке `locale`
export function SitePage({ locale }: { locale: SiteLocale }) {
  const content = contentFor(locale);
  return (
    <div className="site">
      <AlternateLinks />
      <SiteNav locale={locale} content={content} />
      <main>
        <Decor />
        <Welcome locale={locale} content={content} />
        <Schedule content={content} />
        <Location content={content} />
        <DressCode content={content} />
        <Finale content={content} />
      </main>
      <footer className="foot">
        <p>
          {formatEventDate(event.startsAt, locale, '.')}
          {'   ·   '}
          {content.finale.brand}
        </p>
        {isFeatureEnabled('gallery') ? (
          <a href={`/${locale}/gallery`}>{content.nav.photos}</a>
        ) : null}
      </footer>
    </div>
  );
}
