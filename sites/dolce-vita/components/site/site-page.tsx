import { rsvpSample, type RsvpSampleState } from '@/content/fixtures/rsvp';
import { uiFor } from '@/content/ui';
import { isFeatureEnabled } from '@/lib/features';
import { formatEventDate } from '@/lib/format';
import { eyebrowOf, visibleSections } from '@/lib/sections';
import type { SiteData } from '@/lib/site-data';
import { Closing } from './closing';
import { Decor } from './decor';
import { DressCode } from './dress-code';
import { Finale } from './finale';
import { Location } from './location';
import { RsvpSection } from './rsvp/rsvp-section';
import { Schedule } from './schedule';
import { SiteNav } from './site-nav';
import { Welcome } from './welcome';
import { Wishes } from './wishes';

// hreflang-ссылки на языки с наполнением и на основной как запасной (ADR-04)
function AlternateLinks({ locales }: { locales: readonly string[] }) {
  return (
    <>
      {locales.map((locale) => (
        <link key={locale} rel="alternate" hrefLang={locale} href={`/${locale}`} />
      ))}
      <link rel="alternate" hrefLang="x-default" href="/" />
    </>
  );
}

// Подпись режима (ADR-04 site-content): образец — аккуратная пометка для портфолио,
// предпросмотр — заметная плашка, чтобы черновик не спутать с сайтом для гостей
function ModeBadge({ data }: { data: SiteData }) {
  if (data.mode === 'published') return null;
  const ui = uiFor(data.locale);
  return (
    <p className={`mode-badge mode-${data.mode}`} role="note">
      {data.mode === 'sample' ? ui.badges.sample : ui.badges.preview}
    </p>
  );
}

// Одна страница-приглашение на языке data.locale. По личной ссылке (/invite) — та же страница,
// а блок RSVP прокручивается к себе (ADR-01 rsvp-site).
export function SitePage({
  data,
  invite = false,
  rsvpState,
}: {
  data: SiteData;
  invite?: boolean;
  // образец: какое состояние блока RSVP показать (проверка вёрстки)
  rsvpState?: RsvpSampleState;
}) {
  const ui = uiFor(data.locale);
  const sections = visibleSections(data.content);
  const eyebrow = (key: Parameters<typeof eyebrowOf>[1]) => eyebrowOf(sections, key);

  return (
    <div className="site" lang={data.locale}>
      {data.mode === 'published' ? <AlternateLinks locales={data.locales} /> : null}
      <ModeBadge data={data} />
      <SiteNav
        locale={data.locale}
        locales={data.locales}
        sections={sections}
        ui={ui}
        previewKey={data.previewKey}
        invite={invite}
      />
      <main>
        <Decor />
        <Welcome data={data} ui={ui} />
        <Schedule data={data} ui={ui} eyebrow={eyebrow('schedule')} />
        <Location data={data} ui={ui} eyebrow={eyebrow('location')} />
        {sections.includes('dressCode') ? (
          <DressCode data={data} ui={ui} eyebrow={eyebrow('dressCode')} />
        ) : null}
        {sections.includes('wishes') ? (
          <Wishes data={data} ui={ui} eyebrow={eyebrow('wishes')} />
        ) : null}
        {sections.includes('rsvp') ? (
          <RsvpSection
            locale={data.locale}
            ui={ui}
            eyebrow={eyebrow('rsvp')}
            focus={invite}
            sample={data.mode === 'sample' ? rsvpSample(data.locale, rsvpState) : null}
          />
        ) : null}
        <Closing ui={ui} />
        <Finale data={data} ui={ui} />
      </main>
      <footer className="foot">
        <p>
          {data.eventDate
            ? `${formatEventDate(data.eventDate, data.locale, { timezone: data.timezone, separator: '.' })}   ·   `
            : null}
          {ui.finale.brand}
        </p>
        {isFeatureEnabled('gallery') ? (
          <a href={`/${data.locale}/gallery`}>{ui.nav.photos}</a>
        ) : null}
      </footer>
    </div>
  );
}
