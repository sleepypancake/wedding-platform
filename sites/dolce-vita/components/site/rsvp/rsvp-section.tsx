import type { RsvpSample } from '@/content/fixtures/rsvp';
import type { SiteUi } from '@/content/ui';
import type { SiteLocale } from '@/site.config';
import { Eyebrow } from '../eyebrow';
import { RsvpBlock } from './rsvp-block';

// 07 · RSVP — «Вы будете с нами?» (план rsvp-site, ADR-01). Заголовок и вводный текст —
// серверные, как у остальных разделов; форма семьи — клиентский островок.
export function RsvpSection({
  locale,
  ui,
  eyebrow,
  focus,
  sample,
}: {
  locale: SiteLocale;
  ui: SiteUi;
  eyebrow: string;
  focus: boolean;
  sample: RsvpSample | null;
}) {
  return (
    <section id="rsvp" className="section rsvp" aria-labelledby="rsvp-title">
      <div className="inner rsvp-inner">
        <div className="stack rsvp-head">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 id="rsvp-title" className="title rsvp-title">
            {ui.rsvp.title}
          </h2>
          <p className="body-text">{ui.rsvp.intro}</p>
        </div>
        <RsvpBlock locale={locale} focus={focus} sample={sample} />
      </div>
    </section>
  );
}
