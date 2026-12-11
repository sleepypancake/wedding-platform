import { describe, expect, it } from 'vitest';
import {
  hostnameSchema,
  isLocalHostname,
  normalizeHostname,
  revalidateRequestSchema,
  siteResolveSchema,
  siteUrlOfHost,
} from './domain.js';
import {
  updateWeddingLanguagesRequestSchema,
  updateWeddingManagementRequestSchema,
} from './wedding.js';

describe('normalizeHostname', () => {
  it.each([
    ['example.test', 'example.test'],
    ['  Anna-Petr.Example.TEST ', 'anna-petr.example.test'],
    ['www.example.test.', 'www.example.test'],
    ['пример.испытание', 'xn--e1afmkfd.xn--80akhbyknj4f'],
    ['xn--e1afmkfd.xn--80akhbyknj4f', 'xn--e1afmkfd.xn--80akhbyknj4f'],
  ])('приводит %j к виду хранения', (input, expected) => {
    expect(normalizeHostname(input)).toBe(expected);
  });

  it.each([
    'https://example.test',
    'example.test/path',
    'example.test?x=1',
    'example.test#frag',
    'user@example.test',
    'example.test:8443',
    '192.0.2.10',
    '[2001:db8::1]',
    'localhost',
    'localhost:3000',
    'example',
    'exa mple.test',
    '-bad.example.test',
    'bad-.example.test',
    'example.123',
    '',
    `${'a'.repeat(64)}.example.test`,
    `${'a.'.repeat(130)}test`,
  ])('отклоняет %j', (input) => {
    expect(normalizeHostname(input)).toBeNull();
  });

  it('пропускает *.localhost с портом только для разработки', () => {
    expect(normalizeHostname('anna.localhost:3002')).toBeNull();
    expect(normalizeHostname('anna.localhost:3002', { allowLocal: true })).toBe(
      'anna.localhost:3002',
    );
    expect(normalizeHostname('Anna.Localhost', { allowLocal: true })).toBe('anna.localhost');
    // localhost без поддомена — не адрес сайта даже в разработке
    expect(normalizeHostname('localhost:3002', { allowLocal: true })).toBeNull();
    expect(normalizeHostname('anna.localhost:70000', { allowLocal: true })).toBeNull();
  });

  it('schema возвращает нормализованный адрес и понятную ошибку', () => {
    expect(hostnameSchema().parse('Example.TEST')).toBe('example.test');
    const failed = hostnameSchema().safeParse('https://example.test/');
    expect(failed.success).toBe(false);
    expect(failed.error?.issues[0]?.message).toMatch(/без https/);
  });
});

describe('siteUrlOfHost', () => {
  it('https для доменов, http для адресов разработки', () => {
    expect(siteUrlOfHost('example.test')).toBe('https://example.test');
    expect(siteUrlOfHost('anna.localhost:3002')).toBe('http://anna.localhost:3002');
    expect(siteUrlOfHost('localhost:3001')).toBe('http://localhost:3001');
    expect(isLocalHostname('example.localhost.test')).toBe(false);
  });
});

describe('схемы сервера сайта', () => {
  it('ответ resolve и тело revalidate', () => {
    const weddingId = '5a1e0000-0000-4000-8000-000000000001';
    expect(
      siteResolveSchema.safeParse({
        weddingId,
        frontendKey: 'dolce-vita',
        primaryHost: 'example.test',
        primaryUrl: 'https://example.test',
        isPrimary: true,
      }).success,
    ).toBe(true);
    expect(revalidateRequestSchema.safeParse({ weddingId }).success).toBe(true);
    expect(revalidateRequestSchema.safeParse({ weddingId: 'nope' }).success).toBe(false);
  });
});

describe('языки свадьбы', () => {
  it('первый — основной, пустой список и повторы не принимаются', () => {
    expect(updateWeddingLanguagesRequestSchema.safeParse({ languages: ['en', 'ru'] }).success).toBe(
      true,
    );
    expect(updateWeddingLanguagesRequestSchema.safeParse({ languages: [] }).success).toBe(false);
    expect(updateWeddingLanguagesRequestSchema.safeParse({ languages: ['ru', 'ru'] }).success).toBe(
      false,
    );
    expect(updateWeddingLanguagesRequestSchema.safeParse({ languages: ['RU'] }).success).toBe(
      false,
    );
  });

  it('адрес сайта в управлении — по-прежнему источник без пути', () => {
    expect(
      updateWeddingManagementRequestSchema.parse({ siteUrl: 'https://Example.test/' }).siteUrl,
    ).toBe('https://example.test');
  });
});
