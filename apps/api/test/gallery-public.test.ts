import { randomUUID } from 'node:crypto';
import {
  ALBUM_ACCESS_HEADER,
  type Album,
  type Photo,
  type PublicAlbumPhotos,
  type PublicGallery,
  type UnlockAlbumResponse,
} from '@wedding/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FILE_STORAGE, type FileStorage } from '../src/infrastructure/storage/file-storage.js';
import { AlbumAccess, ALBUM_ACCESS_TTL_MS } from '../src/modules/gallery-public/album-access.js';
import {
  GALLERY_REQUESTS_PER_TOKEN,
  UNLOCK_ATTEMPTS_PER_ALBUM_AND_IP,
} from '../src/modules/gallery-public/gallery-throttle.js';
import { createToken, hashToken } from '../src/shared/secret-token.js';
import { jpegBytes, uploadFile } from './helpers/photos.js';
import { login, sessionCookie, startTestApp, testData } from './helpers/test-app.js';

type TestApp = Awaited<ReturnType<typeof startTestApp>>;

let ctx: TestApp;
let storage: FileStorage;
const data = testData(() => ctx.prisma);
let ours: string;
let theirs: string;
let cookie: string;
let theirCookie: string;

const PASSWORD = 'test-album-pass';
const albums = {} as Record<'open' | 'locked' | 'invitation' | 'private' | 'foreign', Album>;
const photoIds = {} as Record<'approved' | 'pending' | 'rejected', string>;
let guestToken: string;

beforeAll(async () => {
  ctx = await startTestApp();
  storage = ctx.app.get<FileStorage>(FILE_STORAGE);
  const couple = await data.createUser();
  const stranger = await data.createUser();
  ours = (await data.createWedding([{ userId: couple.id, role: 'COUPLE' }])).id;
  theirs = (await data.createWedding([{ userId: stranger.id, role: 'COUPLE' }])).id;
  cookie = sessionCookie(await login(ctx.url, couple.email));
  theirCookie = sessionCookie(await login(ctx.url, stranger.email));
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

const api = async <T>(path: string, init: RequestInit & { cookie?: string } = {}) => {
  const { cookie: sessionCookieValue, headers, ...rest } = init;
  const response = await fetch(`${ctx.url}${path}`, {
    ...rest,
    headers: { ...(sessionCookieValue ? { cookie: sessionCookieValue } : {}), ...headers },
  });
  const text = await response.text();

  return {
    status: response.status,
    headers: response.headers,
    text,
    body: (text ? JSON.parse(text) : undefined) as T,
  };
};

const staff = <T>(path: string, method: string, body: unknown, who = cookie) =>
  api<T>(path, {
    method,
    cookie: who,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function makeAlbum(
  weddingId: string,
  who: string,
  body: Record<string, unknown>,
): Promise<Album> {
  const { status, body: album } = await staff<Album>(
    `/weddings/${weddingId}/albums`,
    'POST',
    body,
    who,
  );
  expect(status).toBe(201);
  return album;
}

async function addPhoto(weddingId: string, albumId: string, who: string, status = 'APPROVED') {
  const { status: code, body } = await uploadFile<Photo>(
    ctx.url,
    `/weddings/${weddingId}/albums/${albumId}/photos`,
    await jpegBytes(300, 200),
    { cookie: who },
  );
  expect(code).toBe(201);
  if (status !== 'APPROVED') {
    await ctx.prisma.galleryPhoto.update({
      where: { id: body.id },
      data: { moderationStatus: status as 'PENDING' },
    });
  }
  return body.id;
}

async function createInvitation(
  weddingId: string,
  token: string,
  extra: Record<string, unknown> = {},
) {
  const household = await ctx.prisma.household.create({ data: { weddingId, name: 'Ивановы' } });
  return ctx.prisma.invitation.create({
    data: {
      weddingId,
      householdId: household.id,
      tokenHash: hashToken(token),
      tokenEncrypted: 'test-token',
      ...extra,
    },
  });
}

beforeEach(async () => {
  for (const weddingId of [ours, theirs]) {
    for (const file of await storage.list(`weddings/${weddingId}`)) await storage.delete(file.key);
    await ctx.prisma.mediaAsset.deleteMany({ where: { weddingId } });
    await ctx.prisma.gallery.deleteMany({ where: { weddingId } });
    await ctx.prisma.household.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingModule.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingModule.create({
      data: { weddingId, moduleKey: 'GALLERY', enabled: true },
    });
  }

  albums.open = await makeAlbum(ours, cookie, { name: 'Открытый', visibility: 'PUBLIC' });
  albums.locked = await makeAlbum(ours, cookie, {
    name: 'С паролем',
    visibility: 'PUBLIC',
    password: PASSWORD,
  });
  albums.invitation = await makeAlbum(ours, cookie, {
    name: 'Для своих',
    visibility: 'INVITATION_ONLY',
  });
  albums.private = await makeAlbum(ours, cookie, { name: 'Для пары', visibility: 'PRIVATE' });
  albums.foreign = await makeAlbum(theirs, theirCookie, {
    name: 'Чужой открытый',
    visibility: 'PUBLIC',
  });

  photoIds.approved = await addPhoto(ours, albums.open.id, cookie);
  photoIds.pending = await addPhoto(ours, albums.open.id, cookie, 'PENDING');
  photoIds.rejected = await addPhoto(ours, albums.open.id, cookie, 'REJECTED');
  for (const album of [albums.locked, albums.invitation, albums.private]) {
    await addPhoto(ours, album.id, cookie);
  }
  await addPhoto(theirs, albums.foreign.id, theirCookie);

  guestToken = createToken();
  await createInvitation(ours, guestToken);
});

const publicList = (weddingId = ours) =>
  api<PublicGallery>(`/public/weddings/${weddingId}/gallery`);
const guestList = (token: string) =>
  api<PublicGallery>('/guest/gallery', { headers: { authorization: `Bearer ${token}` } });
const photos = (albumId: string, { token, access }: { token?: string; access?: string } = {}) =>
  api<PublicAlbumPhotos>(`/gallery/albums/${albumId}/photos`, {
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(access ? { [ALBUM_ACCESS_HEADER]: access } : {}),
    },
  });
const unlock = (albumId: string, password: string) =>
  api<UnlockAlbumResponse>(`/public/albums/${albumId}/unlock`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  });

describe('GET /public/weddings/:id/gallery — открытые альбомы', () => {
  it('показывает только PUBLIC-альбомы своей свадьбы, без паролей и чужих данных', async () => {
    const { status, body, text, headers } = await publicList();

    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(body.albums.map((album) => album.name)).toEqual(['Открытый', 'С паролем']);
    expect(body.albums[0]).toEqual({
      id: albums.open.id,
      name: 'Открытый',
      visibility: 'PUBLIC',
      locked: false,
      // только одобренное фото: ожидающее и отклонённое не считаются
      photoCount: 1,
    });
    expect(body.albums[1]).toMatchObject({ locked: true, photoCount: 1 });
    for (const secret of [
      'argon2',
      'passwordHash',
      PASSWORD,
      albums.private.id,
      albums.invitation.id,
      albums.foreign.id,
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('альбомы идут в порядке пары', async () => {
    await staff(`/weddings/${ours}/albums/reorder`, 'POST', {
      albumIds: [albums.private.id, albums.locked.id, albums.invitation.id, albums.open.id],
    });

    expect((await publicList()).body.albums.map((album) => album.name)).toEqual([
      'С паролем',
      'Открытый',
    ]);
  });

  it('выключенная галерея — пустой список', async () => {
    await ctx.prisma.weddingModule.updateMany({
      where: { weddingId: ours },
      data: { enabled: false },
    });

    expect((await publicList()).body).toEqual({ albums: [] });
  });

  it('несуществующая свадьба и неверный идентификатор — 404', async () => {
    expect((await publicList(randomUUID())).status).toBe(404);
    expect((await publicList('not-an-id')).status).toBe(404);
  });

  it('у другой свадьбы — её собственные альбомы', async () => {
    expect((await publicList(theirs)).body.albums.map((album) => album.id)).toEqual([
      albums.foreign.id,
    ]);
  });

  it('вход в систему для этого маршрута не нужен и не даёт лишнего', async () => {
    const withSession = await api<PublicGallery>(`/public/weddings/${ours}/gallery`, { cookie });

    expect(withSession.body.albums).toHaveLength(2);
  });
});

describe('GET /gallery/albums/:id/photos — открытый альбом', () => {
  it('отдаёт только одобренные фото, размеры и рабочие подписанные ссылки', async () => {
    const { status, body, text } = await photos(albums.open.id);

    expect(status).toBe(200);
    expect(body.album).toMatchObject({ id: albums.open.id, name: 'Открытый', photoCount: 1 });
    expect(body.photos.map((photo) => photo.id)).toEqual([photoIds.approved]);
    expect(body.photos[0]).toMatchObject({ width: 300, height: 200 });
    expect(Date.parse(body.linksExpireAt)).toBeGreaterThan(Date.now() + 14 * 60 * 1000);
    expect(Date.parse(body.linksExpireAt)).toBeLessThanOrEqual(Date.now() + 15 * 60 * 1000 + 1000);
    const thumb = await fetch(`${ctx.url}${body.photos[0]!.thumbUrl}`);
    expect(thumb.status).toBe(200);
    expect((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).format).toBe('webp');
    expect((await fetch(`${ctx.url}${body.photos[0]!.displayUrl}`)).status).toBe(200);
    // ни оригинала, ни ключей хранилища, ни служебных полей
    expect(text).not.toContain('original');
    expect(text).not.toContain('storageKey');
    expect(text).not.toContain('moderationStatus');
  });

  it('ссылка на оригинал, собранная по образцу, не работает', async () => {
    const { body } = await photos(albums.open.id);
    const [path = ''] = body.photos[0]!.thumbUrl.split('?');
    const forged = body.photos[0]!.thumbUrl.replace('/thumb?', '/original?');

    expect(path.endsWith('/thumb')).toBe(true);
    expect((await fetch(`${ctx.url}${forged}`)).status).toBe(404);
  });

  it('одобрение и отклонение сразу меняют выдачу', async () => {
    await staff(`/weddings/${ours}/photos/${photoIds.pending}`, 'PATCH', { status: 'APPROVED' });
    await staff(`/weddings/${ours}/photos/${photoIds.approved}`, 'PATCH', { status: 'REJECTED' });

    expect((await photos(albums.open.id)).body.photos.map((photo) => photo.id)).toEqual([
      photoIds.pending,
    ]);
  });

  it('выключенная галерея — 404', async () => {
    await ctx.prisma.weddingModule.updateMany({
      where: { weddingId: ours },
      data: { enabled: false },
    });

    expect((await photos(albums.open.id)).status).toBe(404);
  });

  it('неверный идентификатор и несуществующий альбом — 404', async () => {
    expect((await photos('not-an-id')).status).toBe(404);
    expect((await photos(randomUUID())).status).toBe(404);
  });
});

describe('альбом «только для пары»', () => {
  it('не виден никому: ни без токена, ни с приглашением, ни в списках', async () => {
    const withInvitation = await photos(albums.private.id, { token: guestToken });

    expect((await photos(albums.private.id)).status).toBe(404);
    expect(withInvitation.status).toBe(404);
    expect((await publicList()).text).not.toContain(albums.private.id);
    expect((await guestList(guestToken)).text).not.toContain(albums.private.id);
  });
});

describe('альбом «только по приглашению»', () => {
  it('без токена и с негодным токеном — 404', async () => {
    expect((await photos(albums.invitation.id)).status).toBe(404);
    expect((await photos(albums.invitation.id, { token: createToken() })).status).toBe(404);
    expect((await photos(albums.invitation.id, { token: 'garbage' })).status).toBe(404);
  });

  it('с действующим приглашением этой свадьбы открывается', async () => {
    const { status, body } = await photos(albums.invitation.id, { token: guestToken });

    expect(status).toBe(200);
    expect(body.photos).toHaveLength(1);
    expect((await fetch(`${ctx.url}${body.photos[0]!.thumbUrl}`)).status).toBe(200);
  });

  it('приглашение другой свадьбы не подходит', async () => {
    const foreignToken = createToken();
    await createInvitation(theirs, foreignToken);

    expect((await photos(albums.invitation.id, { token: foreignToken })).status).toBe(404);
  });

  it('отозванное и просроченное приглашение закрывают альбом', async () => {
    const revoked = createToken();
    const expired = createToken();
    await createInvitation(ours, revoked, { status: 'REVOKED' });
    await createInvitation(ours, expired, { expiresAt: new Date(Date.now() - 1000) });

    expect((await photos(albums.invitation.id, { token: revoked })).status).toBe(404);
    expect((await photos(albums.invitation.id, { token: expired })).status).toBe(404);
  });

  it('отзыв после просмотра закрывает альбом сразу', async () => {
    expect((await photos(albums.invitation.id, { token: guestToken })).status).toBe(200);

    await ctx.prisma.invitation.updateMany({
      where: { tokenHash: hashToken(guestToken) },
      data: { status: 'REVOKED' },
    });

    expect((await photos(albums.invitation.id, { token: guestToken })).status).toBe(404);
  });

  it('смена видимости действует сразу', async () => {
    await staff(`/weddings/${ours}/albums/${albums.invitation.id}`, 'PATCH', {
      visibility: 'PRIVATE',
    });

    expect((await photos(albums.invitation.id, { token: guestToken })).status).toBe(404);
  });

  it('альбомы PUBLIC и INVITATION_ONLY в списке гостя; другим гостям — их свадьба', async () => {
    const mine = await guestList(guestToken);
    const foreignToken = createToken();
    await createInvitation(theirs, foreignToken);
    const theirsList = await guestList(foreignToken);

    expect(mine.body.albums.map((album) => album.name)).toEqual([
      'Открытый',
      'С паролем',
      'Для своих',
    ]);
    expect(mine.body.albums.find((album) => album.name === 'Для своих')).toMatchObject({
      visibility: 'INVITATION_ONLY',
      locked: false,
      photoCount: 1,
    });
    expect(theirsList.body.albums.map((album) => album.id)).toEqual([albums.foreign.id]);
  });

  it('список гостя: без токена, с негодным, отозванным и просроченным — 404', async () => {
    const revoked = createToken();
    const expired = createToken();
    await createInvitation(ours, revoked, { status: 'REVOKED' });
    await createInvitation(ours, expired, { expiresAt: new Date(Date.now() - 1000) });

    expect((await api('/guest/gallery')).status).toBe(404);
    expect((await guestList('garbage')).status).toBe(404);
    expect((await guestList(createToken())).status).toBe(404);
    expect((await guestList(revoked)).status).toBe(404);
    expect((await guestList(expired)).status).toBe(404);
  });
});

describe('альбом с паролем', () => {
  it('без отметки доступа и с чужой отметкой — 404', async () => {
    const other = await makeAlbum(ours, cookie, {
      name: 'Другой',
      visibility: 'PUBLIC',
      password: PASSWORD,
    });
    const { body } = await unlock(other.id, PASSWORD);

    expect((await photos(albums.locked.id)).status).toBe(404);
    expect((await photos(albums.locked.id, { access: 'garbage' })).status).toBe(404);
    // отметка другого альбома не открывает этот
    expect((await photos(albums.locked.id, { access: body.access })).status).toBe(404);
  });

  it('правильный пароль даёт отметку на 12 часов, и с ней альбом открывается', async () => {
    const { status, body, headers } = await unlock(albums.locked.id, PASSWORD);

    expect(status).toBe(200);
    expect(headers.get('cache-control')).toBe('no-store');
    const hours = (Date.parse(body.expiresAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(11.9);
    expect(hours).toBeLessThanOrEqual(12);
    expect(body.access).not.toContain(PASSWORD);

    const opened = await photos(albums.locked.id, { access: body.access });
    expect(opened.status).toBe(200);
    expect(opened.body.photos).toHaveLength(1);
    expect(opened.body.album.locked).toBe(true);
  });

  it('неверный пароль, пустой пароль и «нет такого» отвечают одинаково', async () => {
    const wrong = await unlock(albums.locked.id, 'wrong-password');
    const missing = await unlock(randomUUID(), PASSWORD);
    const noPassword = await unlock(albums.open.id, PASSWORD);
    const privateAlbum = await unlock(albums.private.id, PASSWORD);
    const invitation = await unlock(albums.invitation.id, PASSWORD);
    const foreign = await unlock(albums.foreign.id, PASSWORD);

    for (const response of [wrong, missing, noPassword, privateAlbum, invitation, foreign]) {
      expect(response.status).toBe(404);
      expect(response.text).toBe(wrong.text);
    }
    expect(
      (await api(`/public/albums/${albums.locked.id}/unlock`, { method: 'POST' })).status,
    ).toBe(400);
  });

  it('смена пароля обнуляет выданные отметки', async () => {
    const { body } = await unlock(albums.locked.id, PASSWORD);
    await staff(`/weddings/${ours}/albums/${albums.locked.id}`, 'PATCH', {
      password: 'brand-new-pass',
    });

    expect((await photos(albums.locked.id, { access: body.access })).status).toBe(404);
    expect((await unlock(albums.locked.id, PASSWORD)).status).toBe(404);
    const fresh = await unlock(albums.locked.id, 'brand-new-pass');
    expect((await photos(albums.locked.id, { access: fresh.body.access })).status).toBe(200);
  });

  it('закрытие альбома действует сразу, даже с действующей отметкой', async () => {
    const { body } = await unlock(albums.locked.id, PASSWORD);
    await staff(`/weddings/${ours}/albums/${albums.locked.id}`, 'PATCH', { visibility: 'PRIVATE' });

    expect((await photos(albums.locked.id, { access: body.access })).status).toBe(404);
    expect((await unlock(albums.locked.id, PASSWORD)).status).toBe(404);
  });

  it('снятие пароля открывает альбом всем', async () => {
    await staff(`/weddings/${ours}/albums/${albums.locked.id}`, 'PATCH', { password: null });

    expect((await photos(albums.locked.id)).status).toBe(200);
  });

  it('выключенная галерея закрывает и ввод пароля', async () => {
    await ctx.prisma.weddingModule.updateMany({
      where: { weddingId: ours },
      data: { enabled: false },
    });

    expect((await unlock(albums.locked.id, PASSWORD)).status).toBe(404);
  });

  it('подделанная и изменённая отметка не работает', async () => {
    const { body } = await unlock(albums.locked.id, PASSWORD);
    const [expires, print, signature] = body.access.split('.');
    const later = String(Number(expires) + 86_400);

    for (const forged of [
      `${later}.${print}.${signature}`,
      `${expires}.${print}.${signature}x`,
      `${expires}.0000000000000000.${signature}`,
      `${expires}.${print}`,
      `${body.access}.extra`,
      '..',
    ]) {
      expect((await photos(albums.locked.id, { access: forged })).status).toBe(404);
    }
  });

  it('после лимита неверных паролей — 429, даже с правильным; другой альбом не затронут', async () => {
    const target = await makeAlbum(ours, cookie, {
      name: 'Под лимитом',
      visibility: 'PUBLIC',
      password: PASSWORD,
    });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < UNLOCK_ATTEMPTS_PER_ALBUM_AND_IP; attempt += 1) {
      statuses.push((await unlock(target.id, `wrong-${attempt}-password`)).status);
    }

    const blocked = await unlock(target.id, PASSWORD);
    const other = await unlock(albums.locked.id, PASSWORD);

    expect(new Set(statuses)).toEqual(new Set([404]));
    expect(blocked.status).toBe(429);
    expect(other.status).toBe(200);
  });

  it('лимит попыток не обходится написанием идентификатора заглавными буквами', async () => {
    const target = await makeAlbum(ours, cookie, {
      name: 'Регистр',
      visibility: 'PUBLIC',
      password: PASSWORD,
    });
    for (let attempt = 0; attempt < UNLOCK_ATTEMPTS_PER_ALBUM_AND_IP; attempt += 1) {
      await unlock(
        attempt % 2 === 0 ? target.id : target.id.toUpperCase(),
        `wrong-${attempt}-pass`,
      );
    }

    expect((await unlock(target.id.toUpperCase(), PASSWORD)).status).toBe(429);
    expect((await unlock(target.id, PASSWORD)).status).toBe(429);
  });
});

describe('AlbumAccess: срок отметки', () => {
  const access = new AlbumAccess({
    MEDIA_URL_KEY: 'dGVzdC1tZWRpYS1rZXktMDEyMzQ1Njc4OWFiY2RlZmc=',
  } as never);
  const albumId = randomUUID();

  it('действует 12 часов и ни секундой дольше', () => {
    const now = new Date('2026-01-01T10:00:00Z');
    const { access: token } = access.issue(albumId, 'test-hash', now);

    expect(
      access.verify(
        albumId,
        'test-hash',
        token,
        new Date(now.getTime() + ALBUM_ACCESS_TTL_MS - 1000),
      ),
    ).toBe(true);
    expect(
      access.verify(albumId, 'test-hash', token, new Date(now.getTime() + ALBUM_ACCESS_TTL_MS)),
    ).toBe(false);
    expect(
      access.verify(albumId, 'test-hash', token, new Date(now.getTime() + 24 * 3_600_000)),
    ).toBe(false);
  });

  it('привязана к альбому и к паролю', () => {
    const { access: token } = access.issue(albumId, 'test-hash');

    expect(access.verify(randomUUID(), 'test-hash', token)).toBe(false);
    expect(access.verify(albumId, 'other-hash', token)).toBe(false);
    expect(access.verify(albumId, 'test-hash', undefined)).toBe(false);
  });
});

describe('лимиты запросов', () => {
  it('по приглашению: сверх лимита — 429, а открытые альбомы без токена не страдают', async () => {
    const results: number[] = [];
    for (let index = 0; index < GALLERY_REQUESTS_PER_TOKEN + 1; index += 1) {
      results.push((await guestList(guestToken)).status);
    }

    expect(results.slice(0, GALLERY_REQUESTS_PER_TOKEN)).not.toContain(429);
    expect(results.at(-1)).toBe(429);
    // другое приглашение не затронуто, как и анонимный просмотр открытого альбома
    const other = createToken();
    await createInvitation(ours, other);
    expect((await guestList(other)).status).toBe(200);
    expect((await photos(albums.open.id)).status).toBe(200);
  });

  it('анонимные посетители не делят счётчик по токену', async () => {
    const statuses = await Promise.all(
      Array.from({ length: GALLERY_REQUESTS_PER_TOKEN + 20 }, () => photos(albums.open.id)),
    );

    expect(statuses.every((response) => response.status === 200)).toBe(true);
  });
});
