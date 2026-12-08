import { describe, expect, it } from 'vitest';
import { emailSchema, loginRequestSchema, newPasswordSchema } from './auth.js';
import { weddingSlugSchema } from './wedding.js';

describe('emailSchema', () => {
  it('приводит email к нижнему регистру и убирает пробелы по краям', () => {
    expect(emailSchema.parse('  Test-User@Example.TEST ')).toBe('test-user@example.test');
  });

  it('отклоняет строку, не похожую на email', () => {
    expect(emailSchema.safeParse('test-user').success).toBe(false);
  });
});

describe('loginRequestSchema', () => {
  it('не меняет пароль', () => {
    const body = { email: 'test-user@example.test', password: '  Test-Password  ' };

    expect(loginRequestSchema.parse(body)).toEqual(body);
  });

  it.each(['', 'a'.repeat(129)])('отклоняет пустой и слишком длинный пароль', (password) => {
    const body = { email: 'test-user@example.test', password };

    expect(loginRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('newPasswordSchema', () => {
  it.each([
    [11, false],
    [12, true],
    [128, true],
    [129, false],
  ])('пароль длиной %i: %s', (length, success) => {
    expect(newPasswordSchema.safeParse('a'.repeat(length)).success).toBe(success);
  });
});

describe('weddingSlugSchema', () => {
  it.each(['test-wedding', 'a1'])('принимает %s', (slug) => {
    expect(weddingSlugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(['', 'Test', 'a--b', '-a', 'a b', 'свадьба', 'a'.repeat(64)])(
    'отклоняет «%s»',
    (slug) => {
      expect(weddingSlugSchema.safeParse(slug).success).toBe(false);
    },
  );
});
