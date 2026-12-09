import { describe, expect, it } from 'vitest';
import { createGuestRequestSchema, createHouseholdRequestSchema } from './guests.js';
import { weddingNameSchema } from './wedding.js';

const NUL = String.fromCharCode(0);

describe('нулевой символ в тексте', () => {
  it('отклоняется в названии свадьбы и семьи, имени гостя и необязательных полях', () => {
    const text = `a${NUL}b`;

    expect(weddingNameSchema.safeParse(text).success).toBe(false);
    expect(createHouseholdRequestSchema.safeParse({ name: text }).success).toBe(false);
    expect(createHouseholdRequestSchema.safeParse({ name: 'a', notes: text }).success).toBe(false);
    expect(createGuestRequestSchema.safeParse({ firstName: text }).success).toBe(false);
    expect(createGuestRequestSchema.safeParse({ firstName: 'a', lastName: text }).success).toBe(
      false,
    );
  });

  it('не мешает обычному тексту с переносами строк', () => {
    expect(createGuestRequestSchema.parse({ firstName: 'a', notes: ' x\ny ' }).notes).toBe('x\ny');
  });
});
