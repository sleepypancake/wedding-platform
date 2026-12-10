/* eslint-disable @next/next/no-img-element -- фото наполнения идут через сервер сайта (ADR-07) */

import type { DolceVitaContent } from '@wedding/contracts';
import type { SiteUi } from '@/content/ui';
import type { SiteData } from '@/lib/site-data';
import { Eyebrow } from './eyebrow';
import { Illustration } from './illustration';
import { MapPlaceholder } from './map-placeholder';
import { Pin } from './pin';

type Point = DolceVitaContent['location']['points'][number];

// Кнопка-ссылка на карту или маршрут; без ссылки кнопки нет
function LinkButton({ label, url }: { label: string; url: string }) {
  if (!url) return null;
  return (
    <a className="route" href={url} target="_blank" rel="noopener noreferrer">
      {label} <span aria-hidden="true">{'↗︎'}</span>
    </a>
  );
}

// Точка на карте: название, адрес, фото места или рисованная карта, описание и ссылки
function PointCard({ point, data, ui }: { point: Point; data: SiteData; ui: SiteUi }) {
  const photo = point.photo ? data.media[point.photo] : undefined;
  return (
    <article className="map-block point">
      <Pin />
      <h3 className="italic">{point.name}</h3>
      {point.address ? <p className="point-address">{point.address}</p> : null}
      {photo ? (
        <img
          className="point-photo"
          src={photo.display}
          alt={point.name}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <MapPlaceholder />
      )}
      {point.description ? <p className="body-text point-desc">{point.description}</p> : null}
      {point.mapUrl || point.routeUrl ? (
        <div className="point-links">
          <LinkButton label={ui.location.mapButton} url={point.mapUrl} />
          <LinkButton label={ui.location.routeButton} url={point.routeUrl} />
        </div>
      ) : null}
    </article>
  );
}

// 03 · Location: от 1 до 4 точек (ADR-01 site-content). Одна точка — как в макете: слева
// заголовок и церковь, справа карточка с картой; несколько — карточки под заголовком, на
// компьютере в ряд.
export function Location({ data, ui, eyebrow }: { data: SiteData; ui: SiteUi; eyebrow: string }) {
  const { location } = data.content;
  const single = location.points.length === 1;
  const head = (
    <>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 id="location-title" className="title">
        {ui.location.title}
      </h2>
      <Illustration name="church" className="church" />
      {location.intro ? <p className="subtitle">{location.intro}</p> : null}
    </>
  );

  if (single) {
    return (
      <section id="location" className="section" aria-labelledby="location-title">
        <div className="inner location-grid">
          <div className="stack">{head}</div>
          <div className="stack">
            <div className="map-wrap">
              <Illustration name="lemons" className="decor map-lemons" />
              <PointCard point={location.points[0]!} data={data} ui={ui} />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="location" className="section" aria-labelledby="location-title">
      <div className="inner stack location-head">{head}</div>
      <div className="inner">
        <ul className="points" data-count={location.points.length}>
          {location.points.map((point) => (
            <li key={point.id}>
              <PointCard point={point} data={data} ui={ui} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
