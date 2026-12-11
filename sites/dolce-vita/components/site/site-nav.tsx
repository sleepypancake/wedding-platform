import type { SiteUi } from '@/content/ui';
import { isFeatureEnabled } from '@/lib/features';
import type { SectionKey } from '@/lib/sections';
import type { SiteLocale } from '@/site.config';
import { LanguageSwitcher } from './language-switcher';

const ANCHORS: Record<SectionKey, string> = {
  schedule: '#schedule',
  location: '#location',
  dressCode: '#dress-code',
  wishes: '#wishes',
  rsvp: '#rsvp',
};

// Верх страницы: на телефоне только язык (в макете меню нет), от 960 px — ещё и якорные ссылки.
// Пункты — только видимых разделов (ADR-01 site-content).
export function SiteNav({
  locale,
  locales,
  sections,
  ui,
  previewKey,
  invite = false,
}: {
  locale: SiteLocale;
  locales: readonly SiteLocale[];
  sections: readonly SectionKey[];
  ui: SiteUi;
  previewKey?: string;
  // страница по личной ссылке: языки ведут на /<язык>/invite
  invite?: boolean;
}) {
  const links = [
    { href: '#start', label: ui.nav.start },
    ...sections.map((key) => ({ href: ANCHORS[key], label: ui.nav[key] })),
    ...(isFeatureEnabled('gallery') ? [{ href: `/${locale}/gallery`, label: ui.nav.photos }] : []),
  ];

  return (
    <header className="top">
      <div className="top-inner">
        <nav className="nav" aria-label={ui.nav.label}>
          <ul>
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
        {locales.length > 1 ? (
          <LanguageSwitcher
            current={locale}
            locales={locales}
            label={ui.languageLabel}
            previewKey={previewKey}
            invite={invite}
          />
        ) : null}
      </div>
    </header>
  );
}
