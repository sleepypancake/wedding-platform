/* eslint-disable @next/next/no-img-element -- фото наполнения идут через сервер сайта (ADR-07) */

import type { SiteUi } from '@/content/ui';
import type { SiteData } from '@/lib/site-data';
import { Eyebrow } from './eyebrow';

// Сетка референсов: 1–6 фото; одно — во всю ширину по своим пропорциям
function Refs({
  title,
  ids,
  alt,
  data,
}: {
  title: string;
  ids: readonly string[];
  alt: (n: number) => string;
  data: SiteData;
}) {
  const photos = ids.map((id) => data.media[id]).filter((photo) => photo !== undefined);
  if (photos.length === 0) return null;
  return (
    <div className="refs-group">
      <h3 className="italic">{title}</h3>
      <ul className="refs" data-count={photos.length}>
        {photos.map((photo, index) => (
          <li key={`${photo.display}-${index}`}>
            <img
              src={photos.length === 1 ? photo.display : photo.thumb}
              alt={alt(index + 1)}
              loading="lazy"
              decoding="async"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

// 04 · Dress code: настроение, описание, фото палитры, референсы «для неё» и «для него».
// Всё по желанию; пустой блок не показывается, пустой раздел страница не рисует вовсе.
export function DressCode({ data, ui, eyebrow }: { data: SiteData; ui: SiteUi; eyebrow: string }) {
  const { dressCode } = data.content;
  const palette = dressCode.palette ? data.media[dressCode.palette] : undefined;
  const hasRefs = dressCode.forHer.length > 0 || dressCode.forHim.length > 0;
  return (
    <section id="dress-code" className="section" aria-labelledby="dress-title">
      <div className={hasRefs ? 'inner dress-grid' : 'inner dress-grid dress-single'}>
        <div className="stack">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h2 id="dress-title" className="title">
            {ui.dressCode.title}
          </h2>
          {dressCode.mood ? <p className="subtitle subtitle-small">{dressCode.mood}</p> : null}
          {dressCode.text ? <p className="body-text">{dressCode.text}</p> : null}
          {palette ? (
            <img
              className="palette"
              src={palette.display}
              alt={ui.dressCode.paletteAlt}
              loading="lazy"
              decoding="async"
            />
          ) : null}
        </div>
        {hasRefs ? (
          <div className="stack dress-strips">
            <Refs
              title={ui.dressCode.forHer}
              ids={dressCode.forHer}
              alt={ui.dressCode.forHerAlt}
              data={data}
            />
            <Refs
              title={ui.dressCode.forHim}
              ids={dressCode.forHim}
              alt={ui.dressCode.forHimAlt}
              data={data}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
