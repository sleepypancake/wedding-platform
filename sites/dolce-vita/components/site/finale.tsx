import type { SiteUi } from '@/content/ui';
import { coupleNames } from '@/lib/sections';
import type { SiteData } from '@/lib/site-data';
import { Illustration } from './illustration';

// 08 · Con amore: лимонная веточка, девиз, подпись из имён и завершающая линия
export function Finale({ data, ui }: { data: SiteData; ui: SiteUi }) {
  return (
    <section className="section finale" aria-labelledby="finale-title">
      <div className="inner stack">
        <Illustration name="lemons" className="finale-art" />
        <h2 id="finale-title" className="italic finale-tagline">
          {ui.finale.tagline} {ui.finale.taglineSecond}
        </h2>
        <p className="finale-signoff">
          <span>{ui.finale.signoff}</span> <span>{coupleNames(data.content, ui)}</span>
        </p>
        <hr />
      </div>
    </section>
  );
}
