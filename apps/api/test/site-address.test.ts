import { describe, expect, it } from 'vitest';
import { isSafeTarget } from '../src/modules/site-content/site-notifier.js';
import {
  allowsLocalAddresses,
  hostOfSiteUrl,
  isPlatformSubdomain,
  lookupHost,
  siteUrlFrom,
  subdomainOf,
  transferableHost,
} from '../src/modules/site-domains/site-address.js';

describe('основной адрес сайта', () => {
  it('основной проверенный адрес важнее поля настроек', () => {
    expect(
      siteUrlFrom({
        settings: { siteUrl: 'https://old.example.test' },
        website: { frontendKey: 'dolce-vita', domains: [{ hostname: 'new.example.test' }] },
      }),
    ).toBe('https://new.example.test');
    expect(
      siteUrlFrom({
        settings: { siteUrl: 'https://old.example.test' },
        website: { frontendKey: 'dolce-vita', domains: [] },
      }),
    ).toBe('https://old.example.test');
    expect(siteUrlFrom({ settings: null, website: null })).toBeNull();
    expect(
      siteUrlFrom({
        settings: null,
        website: { frontendKey: 'dolce-vita', domains: [{ hostname: 'anna.localhost:3002' }] },
      }),
    ).toBe('http://anna.localhost:3002');
  });

  it('хост из адреса настроек и поддомен платформы', () => {
    expect(hostOfSiteUrl('https://Example.test/')).toBe('example.test');
    expect(hostOfSiteUrl('http://localhost:3001')).toBe('localhost:3001');
    expect(hostOfSiteUrl('https://example.test/path')).toBeNull();
    expect(subdomainOf('anna-petr', 'example.test')).toBe('anna-petr.example.test');
    expect(subdomainOf('anna', 'localhost:3002')).toBe('anna.localhost:3002');
  });

  it('в адреса сайта переносится хост, как его ищет API; IP и чужой порт — нет', () => {
    expect(transferableHost('https://Anna.Example.test:443/')).toBe('anna.example.test');
    expect(transferableHost('http://localhost:3103')).toBe('localhost:3103');
    expect(transferableHost('http://anna.localhost:3104')).toBe('anna.localhost:3104');
    expect(transferableHost('https://192.0.2.10')).toBeNull();
    expect(transferableHost('https://example.test:8443')).toBeNull();
    expect(transferableHost('https://example.test/path')).toBeNull();
  });

  it('поддомен платформы — одна метка перед доменом платформы', () => {
    expect(isPlatformSubdomain('anna.example.test', 'example.test')).toBe(true);
    expect(isPlatformSubdomain('a.b.example.test', 'example.test')).toBe(false);
    expect(isPlatformSubdomain('example.test', 'example.test')).toBe(false);
    expect(isPlatformSubdomain('anna.example.test', undefined)).toBe(false);
    expect(isPlatformSubdomain('anna.localhost:3002', 'localhost:3002')).toBe(true);
  });

  it('адреса *.localhost — только когда платформа сама на localhost', () => {
    expect(allowsLocalAddresses('localhost:3002')).toBe(true);
    expect(allowsLocalAddresses('example.test')).toBe(false);
    expect(allowsLocalAddresses(undefined)).toBe(false);
  });

  it('адрес из Host для поиска', () => {
    expect(lookupHost(' Anna.Example.TEST. ')).toBe('anna.example.test');
    expect(lookupHost('anna.localhost:3002')).toBe('anna.localhost:3002');
    expect(lookupHost('anna.example.test.:443')).toBe('anna.example.test');
    expect(lookupHost('bad host')).toBeNull();
    expect(lookupHost('')).toBeNull();
    expect(lookupHost('x'.repeat(300))).toBeNull();
  });

  it('секрет сброса кэша уходит и на адреса разработки *.localhost', () => {
    expect(isSafeTarget('http://anna.localhost:3002')).toBe(true);
    expect(isSafeTarget('http://anna.localhost.example.test')).toBe(false);
  });
});
