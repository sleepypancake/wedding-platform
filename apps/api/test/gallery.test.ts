import { randomUUID } from 'node:crypto';
import {
  MEDIA_BYTES_PER_WEDDING_LIMIT,
  PHOTOS_PER_WEDDING_LIMIT,
  UPLOAD_MAX_BYTES,
  type Album,
  type Photo,
  type WeddingModule,
} from '@wedding/contracts';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assetPrefix,
  FILE_STORAGE,
  variantKey,
  type FileStorage,
} from '../src/infrastructure/storage/file-storage.js';
import { call, login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';
import { jpegBytes, pngBytes, uploadFile } from './helpers/photos.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;
type Who = 'couple' | 'planner' | 'admin' | 'stranger';

let ctx: TestApp;
let storage: FileStorage;
const data = testData(() => ctx.prisma);
const cookies = {} as Record<Who, string>;
let ours: string;
let theirs: string;

beforeAll(async () => {
  ctx = await startTestApp();
  storage = ctx.app.get<FileStorage>(FILE_STORAGE);

  const users = {
    couple: await data.createUser(),
    planner: await data.createUser(),
    admin: await data.createUser({ platformAdmin: true }),
    stranger: await data.createUser(),
  };
  ours = (
    await data.createWedding([
      { userId: users.couple.id, role: 'COUPLE' },
      { userId: users.planner.id, role: 'PLANNER' },
    ])
  ).id;
  theirs = (await data.createWedding([{ userId: users.stranger.id, role: 'COUPLE' }])).id;

  for (const [who, user] of Object.entries(users)) {
    cookies[who as Who] = sessionCookie(await login(ctx.url, user.email));
  }
});

beforeEach(async () => {
  // чистая галерея и включённый модуль у обеих свадеб
  for (const weddingId of [ours, theirs]) {
    for (const file of await filesOf(weddingId)) await storage.delete(file.key);
    await ctx.prisma.mediaAsset.deleteMany({ where: { weddingId } });
    await ctx.prisma.gallery.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingModule.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingModule.create({
      data: { weddingId, moduleKey: 'GALLERY', enabled: true },
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const send = <T = Record<string, unknown>>(
  who: Who | null,
  path: string,
  method = 'GET',
  body?: unknown,
) => call<T>(ctx.url, path, { method, body, cookie: who ? cookies[who] : undefined });

const albumsPath = (weddingId = ours) => `/weddings/${weddingId}/albums`;
const upload = (
  who: Who | null,
  albumId: string,
  bytes: Buffer | Uint8Array,
  weddingId = ours,
  contentType = 'image/jpeg',
) =>
  uploadFile<Photo>(ctx.url, `${albumsPath(weddingId)}/${albumId}/photos`, bytes, {
    cookie: who ? cookies[who] : undefined,
    contentType,
  });

async function createAlbum(
  body: Record<string, unknown> = {},
  weddingId = ours,
  who: Who = 'couple',
) {
  const response = await send<Album>(who, albumsPath(weddingId), 'POST', {
    name: 'Церемония',
    ...body,
  });
  expect(response.status).toBe(201);
  return response.body;
}

async function uploadPhoto(albumId: string, weddingId = ours, bytes?: Buffer) {
  const response = await upload(
    weddingId === ours ? 'couple' : 'stranger',
    albumId,
    bytes ?? (await jpegBytes()),
    weddingId,
  );
  expect(response.status).toBe(201);
  return response.body;
}

async function filesOf(weddingId: string) {
  return storage.list(`weddings/${weddingId}`);
}

describe('альбомы', () => {
  it('создаётся закрытым, с названием без пробелов по краям и следующим номером по порядку', async () => {
    const first = await createAlbum({ name: '  Церемония ' });
    const second = await createAlbum({ name: 'Банкет', visibility: 'INVITATION_ONLY' });

    expect(first).toMatchObject({
      name: 'Церемония',
      visibility: 'PRIVATE',
      hasPassword: false,
      photoCount: 0,
      pendingCount: 0,
    });
    expect(second.sortOrder).toBe(first.sortOrder + 1);
    expect(second.visibility).toBe('INVITATION_ONLY');
  });

  it('галерея свадьбы создаётся при первом альбоме и она одна', async () => {
    expect(await ctx.prisma.gallery.count({ where: { weddingId: ours } })).toBe(0);

    await Promise.all([
      createAlbum({ name: 'А' }),
      createAlbum({ name: 'Б' }),
      createAlbum({ name: 'В' }),
    ]);

    expect(await ctx.prisma.gallery.count({ where: { weddingId: ours } })).toBe(1);
    expect(await ctx.prisma.galleryAlbum.count({ where: { weddingId: ours } })).toBe(3);
    // и из API галерея не видна: только альбомы
    expect((await send<Album[]>('couple', albumsPath())).body).toHaveLength(3);
  });

  it('список идёт по порядку и содержит только альбомы своей свадьбы', async () => {
    const a = await createAlbum({ name: 'А' });
    const b = await createAlbum({ name: 'Б' });
    await createAlbum({ name: 'Чужой' }, theirs, 'stranger');

    const { status, body } = await send<Album[]>('planner', albumsPath());

    expect(status).toBe(200);
    expect(body.map((album) => album.id)).toEqual([a.id, b.id]);
  });

  it('меняет название и видимость', async () => {
    const album = await createAlbum();

    const { status, body } = await send<Album>('couple', `${albumsPath()}/${album.id}`, 'PATCH', {
      name: 'Прогулка',
      visibility: 'PUBLIC',
    });

    expect(status).toBe(200);
    expect(body).toMatchObject({ name: 'Прогулка', visibility: 'PUBLIC' });
  });

  describe('пароль', () => {
    it('хранится хешем Argon2id, а наружу уходит только «пароль есть»', async () => {
      const response = await send<Album>('couple', albumsPath(), 'POST', {
        name: 'С паролем',
        visibility: 'PUBLIC',
        password: 'test-album-pass',
      });

      expect(response.status).toBe(201);
      expect(response.body.hasPassword).toBe(true);
      expect(JSON.stringify(response.body)).not.toContain('test-album-pass');
      expect(JSON.stringify(response.body)).not.toContain('argon2');
      const row = await ctx.prisma.galleryAlbum.findUniqueOrThrow({
        where: { id: response.body.id },
      });
      expect(row.passwordHash).toMatch(/^\$argon2id\$/);
      // и в списке тоже
      const list = await send<Album[]>('couple', albumsPath());
      expect(JSON.stringify(list.body)).not.toContain('argon2');
    });

    it('нельзя задать не открытому альбому', async () => {
      for (const visibility of ['PRIVATE', 'INVITATION_ONLY']) {
        const created = await send('couple', albumsPath(), 'POST', {
          name: 'x',
          visibility,
          password: 'test-album-pass',
        });
        expect(created.status).toBe(400);
      }
      const album = await createAlbum();
      const updated = await send('couple', `${albumsPath()}/${album.id}`, 'PATCH', {
        password: 'test-album-pass',
      });

      expect(updated.status).toBe(400);
      expect(
        await ctx.prisma.galleryAlbum.count({
          where: { weddingId: ours, passwordHash: { not: null } },
        }),
      ).toBe(0);
    });

    it('слишком короткий пароль отклоняется', async () => {
      const album = await createAlbum({ visibility: 'PUBLIC' });

      const { status } = await send('couple', `${albumsPath()}/${album.id}`, 'PATCH', {
        password: '123',
      });

      expect(status).toBe(400);
    });

    it('снимается значением null, а отсутствие поля его не трогает', async () => {
      const album = await createAlbum({ visibility: 'PUBLIC', password: 'test-album-pass' });
      const path = `${albumsPath()}/${album.id}`;

      const renamed = await send<Album>('couple', path, 'PATCH', { name: 'Новое название' });
      expect(renamed.body.hasPassword).toBe(true);

      const cleared = await send<Album>('couple', path, 'PATCH', { password: null });
      expect(cleared.body.hasPassword).toBe(false);
    });

    it('при закрытии альбома пароль сбрасывается: в базе не остаётся пароля у закрытого альбома', async () => {
      const album = await createAlbum({ visibility: 'PUBLIC', password: 'test-album-pass' });

      const { body } = await send<Album>('couple', `${albumsPath()}/${album.id}`, 'PATCH', {
        visibility: 'PRIVATE',
      });

      expect(body).toMatchObject({ visibility: 'PRIVATE', hasPassword: false });
    });

    it('смена пароля заменяет хеш', async () => {
      const album = await createAlbum({ visibility: 'PUBLIC', password: 'test-album-pass' });
      const before = await ctx.prisma.galleryAlbum.findUniqueOrThrow({ where: { id: album.id } });

      await send('couple', `${albumsPath()}/${album.id}`, 'PATCH', {
        password: 'another-test-pass',
      });

      const after = await ctx.prisma.galleryAlbum.findUniqueOrThrow({ where: { id: album.id } });
      expect(after.passwordHash).not.toBe(before.passwordHash);
    });
  });

  it('порядок меняется списком; неполный, повторяющийся и чужой список отклоняются', async () => {
    const [a, b, c] = [
      await createAlbum({ name: 'А' }),
      await createAlbum({ name: 'Б' }),
      await createAlbum({ name: 'В' }),
    ];
    const foreign = await createAlbum({ name: 'Чужой' }, theirs, 'stranger');
    const reorder = (albumIds: string[]) =>
      send<Album[]>('couple', `${albumsPath()}/reorder`, 'POST', { albumIds });

    const ok = await reorder([c!.id, a!.id, b!.id]);
    expect(ok.status).toBe(200);
    expect(ok.body.map((album) => album.name)).toEqual(['В', 'А', 'Б']);

    expect((await reorder([a!.id, b!.id])).status).toBe(400);
    expect((await reorder([a!.id, a!.id, b!.id])).status).toBe(400);
    expect((await reorder([a!.id, b!.id, foreign.id])).status).toBe(400);
    expect((await reorder([])).status).toBe(400);
    expect((await send<Album[]>('couple', albumsPath())).body.map((album) => album.name)).toEqual([
      'В',
      'А',
      'Б',
    ]);
  });

  it('предел числа альбомов', async () => {
    const gallery = await ctx.prisma.gallery.create({ data: { weddingId: ours, name: 'Галерея' } });
    await ctx.prisma.galleryAlbum.createMany({
      data: Array.from({ length: 50 }, (_, index) => ({
        weddingId: ours,
        galleryId: gallery.id,
        name: `Альбом ${index}`,
        sortOrder: index,
      })),
    });

    const { status } = await send('couple', albumsPath(), 'POST', { name: 'Лишний' });

    expect(status).toBe(409);
  });

  it('удаление убирает альбом, фото, записи о файлах и сами файлы, а выбор альбома для гостей сбрасывает', async () => {
    const album = await createAlbum();
    const other = await createAlbum({ name: 'Оставить' });
    await uploadPhoto(album.id);
    await uploadPhoto(album.id);
    const kept = await uploadPhoto(other.id);
    await send('couple', `/weddings/${ours}/modules/GUEST_UPLOADS`, 'PUT', {
      config: { albumId: album.id },
    });
    expect(await filesOf(ours)).toHaveLength(9);

    const { status } = await send('couple', `${albumsPath()}/${album.id}`, 'DELETE');

    expect(status).toBe(204);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(1);
    expect(await ctx.prisma.mediaAsset.count({ where: { weddingId: ours } })).toBe(1);
    expect(await filesOf(ours)).toHaveLength(3);
    const remaining = await send<Photo[]>('couple', `${albumsPath()}/${other.id}/photos`);
    expect(remaining.body.map((photo) => photo.id)).toEqual([kept.id]);
    const module = await send<WeddingModule>('couple', `/weddings/${ours}/modules/GUEST_UPLOADS`);
    expect(module.body.config.albumId).toBeNull();
  });

  it('сбой удаления файла не ломает ответ, а запись уже убрана', async () => {
    const album = await createAlbum();
    await uploadPhoto(album.id);
    vi.spyOn(storage, 'delete').mockRejectedValue(new Error('test storage failure'));

    const { status } = await send('couple', `${albumsPath()}/${album.id}`, 'DELETE');

    expect(status).toBe(204);
    expect(await ctx.prisma.galleryAlbum.count({ where: { weddingId: ours } })).toBe(0);
    expect(await ctx.prisma.mediaAsset.count({ where: { weddingId: ours } })).toBe(0);
  });
});

describe('права и две свадьбы', () => {
  it('без входа — 401, чужому — 404, организатор работает наравне с парой', async () => {
    const album = await createAlbum();
    const photo = await uploadPhoto(album.id);
    const paths: [string, string][] = [
      ['GET', albumsPath()],
      ['POST', albumsPath()],
      ['PATCH', `${albumsPath()}/${album.id}`],
      ['DELETE', `${albumsPath()}/${album.id}`],
      ['GET', `${albumsPath()}/${album.id}/photos`],
      ['GET', `/weddings/${ours}/photos`],
      ['PATCH', `/weddings/${ours}/photos/${photo.id}`],
      ['DELETE', `/weddings/${ours}/photos/${photo.id}`],
      ['GET', `/weddings/${ours}/photos/${photo.id}/original`],
    ];

    for (const [method, path] of paths) {
      expect((await send(null, path, method, method === 'GET' ? undefined : {})).status).toBe(401);
      expect((await send('stranger', path, method, method === 'GET' ? undefined : {})).status).toBe(
        404,
      );
    }
    expect((await send('planner', albumsPath())).status).toBe(200);
    expect((await send('admin', albumsPath())).status).toBe(200);
  });

  it('чужой альбом и чужое фото — как несуществующие, в любой операции', async () => {
    const foreignAlbum = await createAlbum({ name: 'Чужой' }, theirs, 'stranger');
    const foreignPhoto = await uploadPhoto(foreignAlbum.id, theirs);
    const mine = await createAlbum();
    const minePhoto = await uploadPhoto(mine.id);

    const responses = await Promise.all([
      send('couple', `${albumsPath()}/${foreignAlbum.id}`, 'PATCH', { name: 'x' }),
      send('couple', `${albumsPath()}/${foreignAlbum.id}`, 'DELETE'),
      send('couple', `${albumsPath()}/${foreignAlbum.id}/photos`),
      upload('couple', foreignAlbum.id, await jpegBytes()),
      send('couple', `/weddings/${ours}/photos/${foreignPhoto.id}`, 'PATCH', {
        status: 'REJECTED',
      }),
      send('couple', `/weddings/${ours}/photos/${foreignPhoto.id}`, 'DELETE'),
      send('couple', `/weddings/${ours}/photos/${foreignPhoto.id}/original`),
      // перенос своего фото в чужой альбом
      send('couple', `/weddings/${ours}/photos/${minePhoto.id}`, 'PATCH', {
        albumId: foreignAlbum.id,
      }),
    ]);

    expect(responses.map((response) => response.status)).toEqual(Array(8).fill(404));
    // ничего не изменилось
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: theirs } })).toBe(1);
    expect(
      (await ctx.prisma.galleryPhoto.findUniqueOrThrow({ where: { id: minePhoto.id } })).albumId,
    ).toBe(mine.id);
    expect(
      (await send<Photo[]>('stranger', `${albumsPath(theirs)}/${foreignAlbum.id}/photos`)).body,
    ).toHaveLength(1);
  });

  it('список фото свадьбы не содержит чужих', async () => {
    const mine = await createAlbum();
    const foreign = await createAlbum({}, theirs, 'stranger');
    await uploadPhoto(mine.id);
    await uploadPhoto(foreign.id, theirs);

    const { body } = await send<Photo[]>('couple', `/weddings/${ours}/photos`);

    expect(body).toHaveLength(1);
    expect(body[0]?.albumId).toBe(mine.id);
  });

  it('неверный идентификатор в адресе — 404, а не ошибка базы', async () => {
    expect((await send('couple', `${albumsPath()}/not-an-id`, 'DELETE')).status).toBe(404);
    expect((await send('couple', `/weddings/${ours}/photos/not-an-id`, 'DELETE')).status).toBe(404);
  });
});

describe('загрузка фото', () => {
  it('сохраняет три файла, запись и отдаёт размеры и ссылки на миниатюру и обычный размер', async () => {
    const album = await createAlbum();
    const source = await jpegBytes(3000, 2000);

    const { status, body } = await upload('couple', album.id, source);

    expect(status).toBe(201);
    expect(body).toMatchObject({
      albumId: album.id,
      status: 'APPROVED',
      width: 2000,
      height: 1333,
      mimeType: 'image/jpeg',
      uploadedBy: null,
    });
    const row = await ctx.prisma.mediaAsset.findFirstOrThrow({ where: { weddingId: ours } });
    expect(row.storageKey).toBe(assetPrefix(ours, row.id));
    expect(Number(row.sizeBytes)).toBe(body.sizeBytes);
    const files = await filesOf(ours);
    expect(files.map((file) => file.key).sort()).toEqual(
      ['display', 'original', 'thumb'].map((variant) =>
        variantKey(ours, row.id, variant as 'thumb'),
      ),
    );
    expect(files.reduce((sum, file) => sum + file.size, 0)).toBe(body.sizeBytes);
    // по ссылкам файлы открываются, это WebP нужного размера
    const thumb = await fetch(`${ctx.url}${body.thumbUrl}`);
    expect(thumb.status).toBe(200);
    expect(await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).toMatchObject({
      format: 'webp',
      width: 480,
    });
    expect((await fetch(`${ctx.url}${body.displayUrl}`)).status).toBe(200);
  });

  it('оригинал хранится без изменений и скачивается только парой', async () => {
    const album = await createAlbum();
    const source = await jpegBytes(900, 600, { r: 1, g: 2, b: 3 });
    const photo = (await upload('couple', album.id, source)).body;

    const response = await fetch(`${ctx.url}/weddings/${ours}/photos/${photo.id}/original`, {
      headers: { cookie: cookies.planner },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('content-disposition')).toContain('attachment');
    expect(Buffer.from(await response.arrayBuffer()).equals(source)).toBe(true);
    // по подписанной ссылке оригинал не отдаётся
    expect(JSON.stringify(photo)).not.toContain('original');
  });

  it('принимает PNG и WebP; тип определяет содержимое, а не заявленный тип', async () => {
    const album = await createAlbum();
    const png = await upload(
      'couple',
      album.id,
      await pngBytes(),
      ours,
      'application/octet-stream',
    );
    const webp = await upload(
      'couple',
      album.id,
      await sharp({ create: { width: 40, height: 40, channels: 3, background: '#fff' } })
        .webp()
        .toBuffer(),
      ours,
      'text/plain',
    );

    expect(png.body.mimeType).toBe('image/png');
    expect(webp.body.mimeType).toBe('image/webp');
  });

  it('не фото, пустой файл и поддельный тип — 422, без записей и файлов', async () => {
    const album = await createAlbum();

    const pdf = await upload('couple', album.id, Buffer.from('%PDF-1.7 test'), ours, 'image/jpeg');
    const html = await upload(
      'couple',
      album.id,
      Buffer.from('<script>alert(1)</script>'),
      ours,
      'image/png',
    );
    const empty = await upload('couple', album.id, Buffer.alloc(0));

    expect([pdf.status, html.status, empty.status]).toEqual([422, 422, 422]);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('слишком много пикселей — 422, слишком большой файл — 413', async () => {
    const album = await createAlbum();
    // PNG, в заголовке которого 10000×10000, а пикселей нет
    const { crc32 } = await import('node:zlib');
    const chunk = (name: string, body: Buffer) => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(body.length);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(name), body])));
      return Buffer.concat([length, Buffer.from(name), body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(10_000, 0);
    ihdr.writeUInt32BE(10_000, 4);
    ihdr[8] = 8;
    ihdr[9] = 2;
    const bomb = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', Buffer.alloc(0)),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(UPLOAD_MAX_BYTES)]);

    const pixels = await upload('couple', album.id, bomb, ours, 'image/png');
    const large = await upload('couple', album.id, huge);

    expect(pixels.status).toBe(422);
    expect(large.status).toBe(413);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('выключенная галерея — 409, а список и очередь остаются доступными', async () => {
    const album = await createAlbum();
    await uploadPhoto(album.id);
    await ctx.prisma.weddingModule.update({
      where: { weddingId_moduleKey: { weddingId: ours, moduleKey: 'GALLERY' } },
      data: { enabled: false },
    });

    expect((await upload('couple', album.id, await jpegBytes())).status).toBe(409);
    expect((await send<Photo[]>('couple', `${albumsPath()}/${album.id}/photos`)).body).toHaveLength(
      1,
    );
    expect((await send<Photo[]>('couple', `/weddings/${ours}/photos?status=PENDING`)).status).toBe(
      200,
    );
    expect((await send<Album[]>('couple', albumsPath())).status).toBe(200);
  });

  it('галерея без записи о модуле считается выключенной', async () => {
    const album = await createAlbum();
    await ctx.prisma.weddingModule.deleteMany({ where: { weddingId: ours } });

    expect((await upload('couple', album.id, await jpegBytes())).status).toBe(409);
  });

  it('предел числа фото на свадьбу', async () => {
    const album = await createAlbum();
    await seedPhotos(album.id, PHOTOS_PER_WEDDING_LIMIT, 1);

    const { status } = await upload('couple', album.id, await jpegBytes());

    expect(status).toBe(409);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('предел занятого места на свадьбу', async () => {
    const album = await createAlbum();
    await seedPhotos(album.id, 1, MEDIA_BYTES_PER_WEDDING_LIMIT - 10);

    const { status } = await upload('couple', album.id, await jpegBytes());

    expect(status).toBe(409);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('предел одной свадьбы не мешает другой', async () => {
    const album = await createAlbum();
    const foreign = await createAlbum({}, theirs, 'stranger');
    await seedPhotos(album.id, PHOTOS_PER_WEDDING_LIMIT, 1);

    expect((await upload('stranger', foreign.id, await jpegBytes(), theirs)).status).toBe(201);
  });

  it('сбой записи файла не оставляет ни записи, ни файлов', async () => {
    const album = await createAlbum();
    const put = storage.put.bind(storage);
    vi.spyOn(storage, 'put').mockImplementation(async (key, body, type) => {
      if (key.endsWith('/original')) throw new Error('test storage failure');
      await put(key, body, type);
    });

    const { status } = await upload('couple', album.id, await jpegBytes());

    expect(status).toBe(500);
    expect(await ctx.prisma.mediaAsset.count({ where: { weddingId: ours } })).toBe(0);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('сбой записи в базе убирает уже загруженные файлы', async () => {
    const album = await createAlbum();
    vi.spyOn(ctx.prisma, '$transaction').mockRejectedValueOnce(new Error('test database failure'));

    const { status } = await upload('couple', album.id, await jpegBytes());

    expect(status).toBe(500);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('альбом, удалённый во время загрузки, — 404 и файлы убраны', async () => {
    const album = await createAlbum();
    const put = storage.put.bind(storage);
    vi.spyOn(storage, 'put').mockImplementation(async (key, body, type) => {
      await put(key, body, type);
      await ctx.prisma.galleryAlbum.deleteMany({ where: { id: album.id } });
    });

    const { status } = await upload('couple', album.id, await jpegBytes());

    expect(status).toBe(404);
    expect(await filesOf(ours)).toEqual([]);
  });

  it('повторная загрузка того же файла создаёт отдельное фото', async () => {
    const album = await createAlbum();
    const source = await jpegBytes();

    const first = await uploadPhoto(album.id, ours, source);
    const second = await uploadPhoto(album.id, ours, source);

    expect(second.id).not.toBe(first.id);
    expect((await send<Photo[]>('couple', `${albumsPath()}/${album.id}/photos`)).body).toHaveLength(
      2,
    );
  });
});

// Много фото без настоящих файлов: проверяются только пределы
async function seedPhotos(albumId: string, count: number, sizeBytes: number) {
  const assets = Array.from({ length: count }, () => ({ id: randomUUID() }));
  await ctx.prisma.mediaAsset.createMany({
    data: assets.map(({ id }) => ({
      id,
      weddingId: ours,
      storageKey: `weddings/${ours}/${id}`,
      mimeType: 'image/jpeg',
      sizeBytes,
      width: 10,
      height: 10,
    })),
  });
  await ctx.prisma.galleryPhoto.createMany({
    data: assets.map(({ id }) => ({ weddingId: ours, albumId, mediaAssetId: id })),
  });
}

describe('фото: список, статус, перенос, удаление', () => {
  it('фото альбома идут по времени загрузки, все статусы, со счётчиками в списке альбомов', async () => {
    const album = await createAlbum();
    const first = await uploadPhoto(album.id);
    const second = await uploadPhoto(album.id);
    await ctx.prisma.galleryPhoto.update({
      where: { id: second.id },
      data: { moderationStatus: 'PENDING' },
    });
    const third = await uploadPhoto(album.id);
    await ctx.prisma.galleryPhoto.update({
      where: { id: third.id },
      data: { moderationStatus: 'REJECTED' },
    });

    const photos = await send<Photo[]>('couple', `${albumsPath()}/${album.id}/photos`);
    const albums = await send<Album[]>('couple', albumsPath());

    expect(photos.body.map((photo) => [photo.id, photo.status])).toEqual([
      [first.id, 'APPROVED'],
      [second.id, 'PENDING'],
      [third.id, 'REJECTED'],
    ]);
    expect(albums.body[0]).toMatchObject({ photoCount: 1, pendingCount: 1 });
  });

  it('очередь проверки: фото со статусом PENDING всех альбомов, с автором-приглашением', async () => {
    const a = await createAlbum({ name: 'А' });
    const b = await createAlbum({ name: 'Б' });
    await uploadPhoto(a.id);
    const pendingA = await uploadPhoto(a.id);
    const pendingB = await uploadPhoto(b.id);
    const household = await ctx.prisma.household.create({
      data: { weddingId: ours, name: 'Ивановы' },
    });
    const invitation = await ctx.prisma.invitation.create({
      data: {
        weddingId: ours,
        householdId: household.id,
        tokenHash: randomUUID(),
        tokenEncrypted: 'test-token',
      },
    });
    await ctx.prisma.galleryPhoto.update({
      where: { id: pendingA.id },
      data: { moderationStatus: 'PENDING', uploadedByInvitationId: invitation.id },
    });
    await ctx.prisma.galleryPhoto.update({
      where: { id: pendingB.id },
      data: { moderationStatus: 'PENDING' },
    });

    const { status, body } = await send<Photo[]>(
      'couple',
      `/weddings/${ours}/photos?status=PENDING`,
    );

    expect(status).toBe(200);
    expect(body.map((photo) => photo.id).sort()).toEqual([pendingA.id, pendingB.id].sort());
    expect(body.find((photo) => photo.id === pendingA.id)?.uploadedBy).toEqual({
      invitationId: invitation.id,
      householdName: 'Ивановы',
    });
    expect((await send('couple', `/weddings/${ours}/photos?status=DELETED`)).status).toBe(400);
    expect((await send<Photo[]>('couple', `/weddings/${ours}/photos`)).body).toHaveLength(3);
  });

  it('одобрение и отклонение меняют статус', async () => {
    const album = await createAlbum();
    const photo = await uploadPhoto(album.id);
    const path = `/weddings/${ours}/photos/${photo.id}`;

    const rejected = await send<Photo>('couple', path, 'PATCH', { status: 'REJECTED' });
    const approved = await send<Photo>('planner', path, 'PATCH', { status: 'APPROVED' });

    expect(rejected.body.status).toBe('REJECTED');
    expect(approved.body.status).toBe('APPROVED');
    expect((await send('couple', path, 'PATCH', { status: 'WHATEVER' })).status).toBe(400);
  });

  it('фото переносится в другой альбом своей свадьбы', async () => {
    const from = await createAlbum({ name: 'Откуда' });
    const to = await createAlbum({ name: 'Куда' });
    const photo = await uploadPhoto(from.id);

    const { body } = await send<Photo>('couple', `/weddings/${ours}/photos/${photo.id}`, 'PATCH', {
      albumId: to.id,
    });

    expect(body.albumId).toBe(to.id);
    expect((await send<Photo[]>('couple', `${albumsPath()}/${from.id}/photos`)).body).toEqual([]);
    expect((await send<Photo[]>('couple', `${albumsPath()}/${to.id}/photos`)).body).toHaveLength(1);
  });

  it('удаление убирает запись о фото, о файле и три файла', async () => {
    const album = await createAlbum();
    const photo = await uploadPhoto(album.id);
    const other = await uploadPhoto(album.id);

    const { status } = await send('couple', `/weddings/${ours}/photos/${photo.id}`, 'DELETE');

    expect(status).toBe(204);
    expect(await ctx.prisma.mediaAsset.count({ where: { weddingId: ours } })).toBe(1);
    expect(await filesOf(ours)).toHaveLength(3);
    expect(
      (await send<Photo[]>('couple', `${albumsPath()}/${album.id}/photos`)).body.map(
        (item) => item.id,
      ),
    ).toEqual([other.id]);
  });

  it('сбой удаления файла не ломает ответ и не возвращает запись', async () => {
    const album = await createAlbum();
    const photo = await uploadPhoto(album.id);
    vi.spyOn(storage, 'delete').mockRejectedValue(new Error('test storage failure'));

    const { status } = await send('couple', `/weddings/${ours}/photos/${photo.id}`, 'DELETE');

    expect(status).toBe(204);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('оригинал, которого нет в хранилище, — 404', async () => {
    const album = await createAlbum();
    const photo = await uploadPhoto(album.id);
    const asset = await ctx.prisma.mediaAsset.findFirstOrThrow({ where: { weddingId: ours } });
    await storage.delete(variantKey(ours, asset.id, 'original'));

    expect((await send('couple', `/weddings/${ours}/photos/${photo.id}/original`)).status).toBe(
      404,
    );
  });
});

describe('модули GALLERY и GUEST_UPLOADS', () => {
  const modulePath = (key: string, weddingId = ours) => `/weddings/${weddingId}/modules/${key}`;

  beforeEach(async () => {
    await ctx.prisma.weddingModule.deleteMany({ where: { weddingId: ours } });
  });

  it('без записи модуль выключен; читают оба участника', async () => {
    for (const who of ['couple', 'planner'] as const) {
      const { status, body } = await send<WeddingModule>(who, modulePath('GUEST_UPLOADS'));
      expect(status).toBe(200);
      expect(body).toEqual({
        moduleKey: 'GUEST_UPLOADS',
        enabled: false,
        config: { albumId: null },
      });
    }
    expect((await send<WeddingModule>('couple', modulePath('GALLERY'))).body).toEqual({
      moduleKey: 'GALLERY',
      enabled: false,
      config: {},
    });
  });

  it('включает только администратор платформы; пара — 403', async () => {
    const byCouple = await send('couple', modulePath('GALLERY'), 'PUT', { enabled: true });
    const byPlanner = await send('planner', modulePath('GUEST_UPLOADS'), 'PUT', { enabled: true });
    const byAdmin = await send<WeddingModule>('admin', modulePath('GALLERY'), 'PUT', {
      enabled: true,
    });

    expect(byCouple.status).toBe(403);
    expect(byPlanner.status).toBe(403);
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.enabled).toBe(true);
    expect((await send<WeddingModule>('couple', modulePath('GALLERY'))).body.enabled).toBe(true);
  });

  it('альбом для фото гостей выбирает пара и не меняет включённость', async () => {
    const album = await createAlbum();
    await send('admin', modulePath('GUEST_UPLOADS'), 'PUT', { enabled: true });

    const { status, body } = await send<WeddingModule>(
      'couple',
      modulePath('GUEST_UPLOADS'),
      'PUT',
      {
        config: { albumId: album.id },
      },
    );

    expect(status).toBe(200);
    expect(body).toEqual({
      moduleKey: 'GUEST_UPLOADS',
      enabled: true,
      config: { albumId: album.id },
    });
    const cleared = await send<WeddingModule>('planner', modulePath('GUEST_UPLOADS'), 'PUT', {
      config: { albumId: null },
    });
    expect(cleared.body.config.albumId).toBeNull();
    expect(cleared.body.enabled).toBe(true);
  });

  it('выбор альбома до включения модуля сохраняется, модуль остаётся выключенным', async () => {
    const album = await createAlbum();

    const { body } = await send<WeddingModule>('couple', modulePath('GUEST_UPLOADS'), 'PUT', {
      config: { albumId: album.id },
    });

    expect(body.enabled).toBe(false);
    expect(body.config.albumId).toBe(album.id);
  });

  it('чужой альбом и настройки у GALLERY отклоняются', async () => {
    const foreign = await createAlbum({}, theirs, 'stranger');

    expect(
      (
        await send('couple', modulePath('GUEST_UPLOADS'), 'PUT', {
          config: { albumId: foreign.id },
        })
      ).status,
    ).toBe(400);
    expect(
      (await send('couple', modulePath('GALLERY'), 'PUT', { config: { albumId: foreign.id } }))
        .status,
    ).toBe(400);
  });

  it('неизвестный модуль — 404; чужой — 404 и без изменений', async () => {
    expect((await send('couple', modulePath('RSVP'))).status).toBe(404);
    expect((await send('couple', modulePath('RSVP'), 'PUT', { enabled: true })).status).toBe(404);
    expect((await send('stranger', modulePath('GALLERY'))).status).toBe(404);
    expect((await send('stranger', modulePath('GALLERY'), 'PUT', { enabled: true })).status).toBe(
      404,
    );
    expect(await ctx.prisma.weddingModule.count({ where: { weddingId: ours } })).toBe(0);
  });
});
