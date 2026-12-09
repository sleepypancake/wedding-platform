import { describe, expect, it } from 'vitest';
import { forgetAlbumAccess, readAlbumAccess, saveAlbumAccess } from './album-access.js';
import type { StorageLike } from './storage.js';

const memory = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
};

const future = new Date(Date.now() + 3_600_000).toISOString();

describe('хранение доступа к альбому', () => {
  it('сохраняет отметку по альбому и читает её', () => {
    const storage = memory();

    saveAlbumAccess(storage, 'a1', { access: 'mark-1', expiresAt: future });
    saveAlbumAccess(storage, 'a2', { access: 'mark-2', expiresAt: future });

    expect(readAlbumAccess(storage, 'a1')).toBe('mark-1');
    expect(readAlbumAccess(storage, 'a2')).toBe('mark-2');
    expect(readAlbumAccess(storage, 'a3')).toBeNull();
  });

  it('просроченная отметка не отдаётся и убирается', () => {
    const storage = memory();
    saveAlbumAccess(storage, 'a1', {
      access: 'old',
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });

    expect(readAlbumAccess(storage, 'a1')).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it('забыть — убрать отметку', () => {
    const storage = memory();
    saveAlbumAccess(storage, 'a1', { access: 'mark', expiresAt: future });

    forgetAlbumAccess(storage, 'a1');

    expect(readAlbumAccess(storage, 'a1')).toBeNull();
  });

  it('испорченное значение и недоступное хранилище — просто нет отметки', () => {
    const storage = memory();
    storage.setItem('wedding-album-access:a1', '{oops');
    storage.setItem('wedding-album-access:a2', JSON.stringify({ access: 1, expiresAt: future }));
    const forbidden: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };

    expect(readAlbumAccess(storage, 'a1')).toBeNull();
    expect(readAlbumAccess(storage, 'a2')).toBeNull();
    expect(readAlbumAccess(forbidden, 'a1')).toBeNull();
    expect(() =>
      saveAlbumAccess(forbidden, 'a1', { access: 'x', expiresAt: future }),
    ).not.toThrow();
    expect(readAlbumAccess(null, 'a1')).toBeNull();
  });

  it('пароль в хранилище не попадает: там только отметка и срок', () => {
    const storage = memory();

    saveAlbumAccess(storage, 'a1', { access: 'mark', expiresAt: future });

    expect([...storage.data.values()].join()).not.toMatch(/password/i);
  });
});
