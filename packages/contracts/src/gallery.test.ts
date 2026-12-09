import { describe, expect, it } from 'vitest';
import {
  ALBUM_PASSWORD_MAX_LENGTH,
  ALBUM_PASSWORD_MIN_LENGTH,
  createAlbumRequestSchema,
  reorderAlbumsRequestSchema,
  updateAlbumRequestSchema,
  updatePhotoRequestSchema,
} from './gallery.js';

describe('createAlbumRequestSchema', () => {
  it('принимает название и обрезает пробелы по краям', () => {
    expect(createAlbumRequestSchema.parse({ name: '  Церемония ' })).toEqual({ name: 'Церемония' });
  });

  it.each([{ name: '' }, { name: '   ' }, { name: 'я'.repeat(101) }, { name: 'a\u0000b' }])(
    'отклоняет название %j',
    (body) => {
      expect(createAlbumRequestSchema.safeParse(body).success).toBe(false);
    },
  );

  it('отклоняет неизвестную видимость', () => {
    expect(createAlbumRequestSchema.safeParse({ name: 'a', visibility: 'SECRET' }).success).toBe(
      false,
    );
  });
});

describe('пароль альбома', () => {
  it('не обрезается: пробелы по краям — часть пароля', () => {
    expect(updateAlbumRequestSchema.parse({ password: '  abcd ' }).password).toBe('  abcd ');
  });

  it('null снимает пароль, а отсутствие поля не меняет его', () => {
    expect(updateAlbumRequestSchema.parse({ password: null }).password).toBeNull();
    expect(updateAlbumRequestSchema.parse({}).password).toBeUndefined();
  });

  it('держится в границах длины', () => {
    const short = 'a'.repeat(ALBUM_PASSWORD_MIN_LENGTH - 1);
    const long = 'a'.repeat(ALBUM_PASSWORD_MAX_LENGTH + 1);

    expect(updateAlbumRequestSchema.safeParse({ password: short }).success).toBe(false);
    expect(updateAlbumRequestSchema.safeParse({ password: long }).success).toBe(false);
  });
});

describe('порядок альбомов и изменение фото', () => {
  it('порядок — непустой список идентификаторов', () => {
    expect(reorderAlbumsRequestSchema.safeParse({ albumIds: [] }).success).toBe(false);
    expect(reorderAlbumsRequestSchema.safeParse({ albumIds: ['не-id'] }).success).toBe(false);
    expect(
      reorderAlbumsRequestSchema.safeParse({ albumIds: ['6f9619ff-8b86-4011-b42d-00c04fc964ff'] })
        .success,
    ).toBe(true);
  });

  it('статус фото — одно из трёх значений', () => {
    expect(updatePhotoRequestSchema.safeParse({ status: 'APPROVED' }).success).toBe(true);
    expect(updatePhotoRequestSchema.safeParse({ status: 'DELETED' }).success).toBe(false);
  });
});
