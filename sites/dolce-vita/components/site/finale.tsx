import type { SiteContent } from '@/content';
import { Illustration } from './illustration';

// 08 · Con amore: лимонная веточка, девиз, подпись и завершающая линия
export function Finale({ content }: { content: SiteContent }) {
  const { finale } = content;
  return (
    <section className="section finale" aria-labelledby="finale-title">
      <div className="inner stack">
        <Illustration name="lemons" className="finale-art" />
        <h2 id="finale-title" className="italic finale-tagline">
          {finale.tagline} {finale.taglineSecond}
        </h2>
        <p className="finale-signoff">
          <span>{finale.signoffFirst}</span> <span>{finale.signoffSecond}</span>
        </p>
        <hr />
      </div>
    </section>
  );
}
