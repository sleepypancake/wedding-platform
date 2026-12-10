import type { SiteUi } from '@/content/ui';
import type { SiteData } from '@/lib/site-data';
import { Eyebrow } from './eyebrow';

// 05 · Пожелания гостям: до 6 блоков, у каждого заголовок по желанию (ADR-01 site-content).
// Пустой раздел страница не рисует.
export function Wishes({ data, ui, eyebrow }: { data: SiteData; ui: SiteUi; eyebrow: string }) {
  const items = data.content.wishes.items.filter(
    (item) => item.text.trim() !== '' || item.title.trim() !== '',
  );
  return (
    <section id="wishes" className="section" aria-labelledby="wishes-title">
      <div className="inner stack wishes-head">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 id="wishes-title" className="title">
          {ui.wishes.title}
        </h2>
      </div>
      <div className="inner">
        <ul className="wishes-list" data-count={items.length}>
          {items.map((item) => (
            <li key={item.id} className="wish">
              {item.title ? <h3 className="subtitle subtitle-small">{item.title}</h3> : null}
              {item.text ? <p className="body-text">{item.text}</p> : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
