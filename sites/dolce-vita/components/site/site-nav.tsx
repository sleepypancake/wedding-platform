import type { SiteContent } from '@/content';
import { isFeatureEnabled } from '@/lib/features';
import type { SiteLocale } from '@/site.config';
import { LanguageSwitcher } from './language-switcher';

// Верх страницы: на телефоне только язык (в макете меню нет), от 960 px — ещё и якорные ссылки
export function SiteNav({ locale, content }: { locale: SiteLocale; content: SiteContent }) {
  const { nav } = content;
  const links = [
    { href: '#start', label: nav.start },
    { href: '#schedule', label: nav.schedule },
    { href: '#location', label: nav.location },
    { href: '#dress-code', label: nav.dressCode },
    ...(isFeatureEnabled('gallery') ? [{ href: `/${locale}/gallery`, label: nav.photos }] : []),
  ];

  return (
    <header className="top">
      <div className="top-inner">
        <nav className="nav" aria-label={nav.label}>
          <ul>
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <LanguageSwitcher current={locale} label={content.languageLabel} />
      </div>
    </header>
  );
}
