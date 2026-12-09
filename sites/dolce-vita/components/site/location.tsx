import type { SiteContent } from '@/content';
import { event } from '@/content';
import { Eyebrow } from './eyebrow';
import { Illustration } from './illustration';
import { MapPlaceholder } from './map-placeholder';
import { Pin } from './pin';

// Кнопка маршрута: ссылка, если адрес известен, иначе недоступная надпись (как в макете)
function RouteButton({ label, url }: { label: string; url: string | null }) {
  const text = (
    <>
      {label} <span aria-hidden="true">{'↗︎'}</span>
    </>
  );
  return url ? (
    <a className="route" href={url} target="_blank" rel="noopener noreferrer">
      {text}
    </a>
  ) : (
    <span className="route" aria-disabled="true">
      {text}
    </span>
  );
}

// 03 · Location: церковь, абзац со ссылкой на площадку, «Как добраться» и «Где остановиться»
export function Location({
  content,
  routeUrl = event.routeUrl,
}: {
  content: SiteContent;
  routeUrl?: string | null;
}) {
  const { location } = content;
  return (
    <section id="location" className="section" aria-labelledby="location-title">
      <div className="inner location-grid">
        <div className="stack">
          <Eyebrow>{location.eyebrow}</Eyebrow>
          <h2 id="location-title" className="title">
            {location.title}
          </h2>
          <Illustration name="church" className="church" />
          <p className="subtitle">{location.subtitle}</p>
          <p className="body-text">
            {location.venue.before}
            <a href={event.venueUrl} target="_blank" rel="noopener noreferrer">
              {location.venue.link}
            </a>
            {location.venue.after}
          </p>
        </div>
        <div className="stack">
          <div className="map-block">
            <Pin />
            <h3 className="italic">{location.routes[0]}</h3>
            <MapPlaceholder />
            <Pin />
            <h3 className="italic">{location.routes[1]}</h3>
            <MapPlaceholder />
            <RouteButton label={location.routeButton} url={routeUrl} />
          </div>
          <div className="stay">
            <h3 className="italic">{location.stay.title}</h3>
            <p className="body-text">
              {location.stay.text}
              <a href={event.stayUrl} target="_blank" rel="noopener noreferrer">
                {location.stay.link}
              </a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
