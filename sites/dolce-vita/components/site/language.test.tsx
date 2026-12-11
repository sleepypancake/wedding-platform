import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCALE_STORAGE_KEY } from '@wedding/site-kit';
import { LanguageSwitcher } from './language-switcher';
import { LocaleResolver } from './locale-resolver';

const LOCALES = ['ru', 'en', 'hy'] as const;

function setBrowserLanguages(languages: string[]) {
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
}

afterEach(() => {
  vi.restoreAllMocks();
  setBrowserLanguages(['en-US']);
});

describe('LanguageSwitcher', () => {
  it('три ссылки на языках сайта, текущий помечен', () => {
    render(<LanguageSwitcher current="en" locales={LOCALES} label="Language" />);
    const nav = screen.getByRole('navigation', { name: 'Language' });
    expect(nav).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(
      links.map((link) => [
        link.querySelector('.lang-full')?.textContent,
        link.getAttribute('href'),
      ]),
    ).toEqual([
      ['Русский', '/ru'],
      ['English', '/en'],
      ['Հայերեն', '/hy'],
    ]);
    expect(links.map((link) => link.getAttribute('lang'))).toEqual(['ru', 'en', 'hy']);
    expect(screen.getByRole('link', { name: 'EN English' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'RU Русский' })).not.toHaveAttribute('aria-current');
  });

  it('на телефоне видна короткая запись RU / EN / HY, имя ссылки содержит её и название языка', () => {
    render(<LanguageSwitcher current="ru" locales={LOCALES} label="Язык" />);
    const short = Array.from(document.querySelectorAll('.lang-short'));
    expect(short.map((node) => node.textContent)).toEqual(['RU', 'EN', 'HY']);
    // видимая подпись входит в имя ссылки (WCAG 2.5.3), рядом — название языка
    expect(screen.getByRole('link', { name: 'HY Հայերեն' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'RU Русский' })).toBeInTheDocument();
  });

  it('по нажатию запоминает выбор на устройстве', () => {
    render(<LanguageSwitcher current="ru" locales={LOCALES} label="Язык" />);
    fireEvent.click(screen.getByRole('link', { name: 'HY Հայերեն' }));
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('hy');
  });

  it('запрещённое хранилище не ломает ссылку', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    render(<LanguageSwitcher current="ru" locales={LOCALES} label="Язык" />);
    const link = screen.getByRole('link', { name: 'EN English' });
    expect(() => fireEvent.click(link)).not.toThrow();
    expect(link).toHaveAttribute('href', '/en');
  });
});

describe('LanguageSwitcher: языки наполнения', () => {
  it('показывает только языки, на которых есть наполнение', () => {
    render(<LanguageSwitcher current="ru" locales={['ru', 'hy']} label="Язык" />);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/ru',
      '/hy',
    ]);
  });
});

describe('LanguageSwitcher: предпросмотр', () => {
  it('ссылки языков ведут на тот же черновик', () => {
    const key = `1900000000.${'k'.repeat(43)}`;
    render(<LanguageSwitcher current="ru" locales={['ru', 'en']} label="Язык" previewKey={key} />);
    expect(screen.getByRole('link', { name: 'EN English' })).toHaveAttribute(
      'href',
      `/preview?lang=en&key=${encodeURIComponent(key)}`,
    );
  });
});

describe('LocaleResolver', () => {
  const run = () => {
    const navigate = vi.fn();
    render(<LocaleResolver navigate={navigate} />);
    return navigate;
  };

  it('язык браузера без наполнения свадьбы — остаётся на показанном языке', () => {
    setBrowserLanguages(['en-US']);
    const navigate = vi.fn();
    render(<LocaleResolver navigate={navigate} locales={['ru', 'hy']} main="ru" />);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('основной язык наполнения не «ru» — гость с русским браузером уходит на /ru', () => {
    setBrowserLanguages(['ru-RU']);
    const navigate = vi.fn();
    render(<LocaleResolver navigate={navigate} locales={['hy', 'ru']} main="hy" />);
    expect(navigate).toHaveBeenCalledWith('/ru');
  });

  it('выбор гостя побеждает язык браузера', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'hy');
    setBrowserLanguages(['en-US']);
    expect(run()).toHaveBeenCalledWith('/hy');
  });

  it('без выбора берётся язык браузера', () => {
    setBrowserLanguages(['hy-AM', 'ru']);
    expect(run()).toHaveBeenCalledWith('/hy');
  });

  it('язык браузера неизвестен сайту — остаётся основной язык', () => {
    setBrowserLanguages(['de-DE', 'fr']);
    expect(run()).not.toHaveBeenCalled();
  });

  it('выбор гостя «русский» не уводит на язык браузера', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'ru');
    setBrowserLanguages(['en-US']);
    expect(run()).not.toHaveBeenCalled();
  });

  it('запрещённое хранилище не ломает страницу: работает язык браузера', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    setBrowserLanguages(['en-GB']);
    expect(run()).toHaveBeenCalledWith('/en');
  });
});

describe('личная ссылка (план rsvp-site)', () => {
  it('переключатель языка на /invite ведёт на /<язык>/invite', () => {
    render(<LanguageSwitcher current="ru" locales={['ru', 'en']} label="Язык" invite />);
    expect(screen.getByRole('link', { name: 'EN English' })).toHaveAttribute('href', '/en/invite');
  });

  it('/invite → /<язык>/invite вместе с токеном во фрагменте', () => {
    const token = 'T'.repeat(43);
    window.history.replaceState(null, '', `/invite#${token}`);
    setBrowserLanguages(['en-US']);
    const navigate = vi.fn();
    render(<LocaleResolver navigate={navigate} suffix="/invite" />);
    expect(navigate).toHaveBeenCalledWith(`/en/invite#${token}`);
    window.history.replaceState(null, '', '/');
  });

  it('на / фрагмент не переносится: это якорь раздела, а не токен', () => {
    window.history.replaceState(null, '', '/#rsvp');
    setBrowserLanguages(['en-US']);
    const navigate = vi.fn();
    render(<LocaleResolver navigate={navigate} />);
    expect(navigate).toHaveBeenCalledWith('/en');
    window.history.replaceState(null, '', '/');
  });
});
