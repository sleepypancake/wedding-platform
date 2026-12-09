import { randomUUID } from 'node:crypto';
import {
  GUEST_PHOTOS_PER_INVITATION_LIMIT,
  GUEST_PHOTOS_PER_WEDDING_LIMIT,
  type GuestUpload,
  type GuestUploads,
  type Photo,
  type PublicAlbumPhotos,
} from '@wedding/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_STORAGE, type FileStorage } from '../src/infrastructure/storage/file-storage.js';
import { UPLOAD_REQUESTS_PER_TOKEN } from '../src/modules/guest-uploads/upload-throttle.js';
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
let albumId: string;
let tokenA: string;
let tokenB: string;
let invitationA: string;

beforeAll(async () => {
  ctx = await startTestApp();
  storage = ctx.app.get<FileStorage>(FILE_STORAGE);
  const couple = await data.createUser();
  ours = (await data.createWedding([{ userId: couple.id, role: 'COUPLE' }])).id;
  theirs = (await data.createWedding()).id;
  cookie = sessionCookie(await login(ctx.url, couple.email));
});

afterAll(async () => {
  await data.cleanUp();
  await ctx.app.close();
});

async function invite(weddingId: string, token: string, extra: Record<string, unknown> = {}) {
  const household = await ctx.prisma.household.create({
    data: { weddingId, name: `Семья ${token.slice(0, 4)}` },
  });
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

async function album(weddingId: string, name: string, visibility = 'PUBLIC') {
  const gallery =
    (await ctx.prisma.gallery.findFirst({ where: { weddingId } })) ??
    (await ctx.prisma.gallery.create({ data: { weddingId, name: 'Test gallery' } }));
  return (
    await ctx.prisma.galleryAlbum.create({
      data: { weddingId, galleryId: gallery.id, name, visibility: visibility as 'PUBLIC' },
    })
  ).id;
}

beforeEach(async () => {
  for (const weddingId of [ours, theirs]) {
    for (const file of await storage.list(`weddings/${weddingId}`)) await storage.delete(file.key);
    await ctx.prisma.mediaAsset.deleteMany({ where: { weddingId } });
    await ctx.prisma.gallery.deleteMany({ where: { weddingId } });
    await ctx.prisma.household.deleteMany({ where: { weddingId } });
    await ctx.prisma.weddingModule.deleteMany({ where: { weddingId } });
  }
  albumId = await album(ours, 'От гостей');
  await ctx.prisma.weddingModule.createMany({
    data: [
      { weddingId: ours, moduleKey: 'GALLERY', enabled: true },
      { weddingId: ours, moduleKey: 'GUEST_UPLOADS', enabled: true, config: { albumId } },
    ],
  });
  tokenA = createToken();
  tokenB = createToken();
  invitationA = (await invite(ours, tokenA)).id;
  await invite(ours, tokenB);
});

const post = async (token: string | undefined, bytes?: Buffer, contentType?: string) =>
  uploadFile<GuestUpload & Record<string, unknown>>(
    ctx.url,
    '/guest/uploads',
    bytes ?? (await jpegBytes(300, 200)),
    { token, contentType },
  );

const get = async <T>(path: string, token?: string) => {
  const response = await fetch(`${ctx.url}${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const text = await response.text();
  return { status: response.status, text, body: (text ? JSON.parse(text) : undefined) as T };
};

const mine = (token: string) => get<GuestUploads>('/guest/uploads', token);
const del = (token: string | undefined, id: string) =>
  fetch(`${ctx.url}/guest/uploads/${id}`, {
    method: 'DELETE',
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
const staffPhotos = (query = '') =>
  fetch(`${ctx.url}/weddings/${ours}/photos${query}`, { headers: { cookie } }).then(
    (response) => response.json() as Promise<Photo[]>,
  );

describe('POST /guest/uploads', () => {
  it('фото попадает в выбранный альбом на проверку и помнит приглашение', async () => {
    const { status, body } = await post(tokenA);

    expect(status).toBe(201);
    expect(body).toMatchObject({ status: 'PENDING', width: 300, height: 200 });
    expect(body.thumbUrl).toContain('/media/');
    const row = await ctx.prisma.galleryPhoto.findUniqueOrThrow({ where: { id: body.id } });
    expect(row).toMatchObject({
      albumId,
      weddingId: ours,
      moderationStatus: 'PENDING',
      uploadedByInvitationId: invitationA,
    });
    // в ответе нет ничего лишнего: ни оригинала, ни обычного размера, ни автора
    expect(Object.keys(body).sort()).toEqual([
      'height',
      'id',
      'status',
      'thumbUrl',
      'uploadedAt',
      'width',
    ]);
    expect((await fetch(`${ctx.url}${body.thumbUrl}`)).status).toBe(200);
  });

  it('фото уходит в очередь пары и никому другому не видно', async () => {
    const { body } = await post(tokenA);

    const queue = await staffPhotos('?status=PENDING');
    expect(queue.map((photo) => photo.id)).toEqual([body.id]);
    expect(queue[0]?.uploadedBy).toMatchObject({ invitationId: invitationA });
    // гостям открытого альбома оно не показывается, пока пара не одобрит
    const publicView = await get<PublicAlbumPhotos>(`/gallery/albums/${albumId}/photos`);
    await ctx.prisma.galleryAlbum.update({
      where: { id: albumId },
      data: { visibility: 'PUBLIC' },
    });
    expect((await get<PublicAlbumPhotos>(`/gallery/albums/${albumId}/photos`)).body.photos).toEqual(
      [],
    );
    expect(publicView.status).toBe(200);

    await fetch(`${ctx.url}/weddings/${ours}/photos/${body.id}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    expect(
      (await get<PublicAlbumPhotos>(`/gallery/albums/${albumId}/photos`)).body.photos.map(
        (p) => p.id,
      ),
    ).toEqual([body.id]);
  });

  it('без токена, с негодным, отозванным и просроченным токеном — 404 и без файлов', async () => {
    const revoked = createToken();
    const expired = createToken();
    await invite(ours, revoked, { status: 'REVOKED' });
    await invite(ours, expired, { expiresAt: new Date(Date.now() - 1000) });

    const statuses = [
      (await post(undefined)).status,
      (await post('garbage')).status,
      (await post(createToken())).status,
      (await post(revoked)).status,
      (await post(expired)).status,
    ];

    expect(statuses).toEqual([404, 404, 404, 404, 404]);
    expect(await storage.list(`weddings/${ours}`)).toEqual([]);
  });

  it('выключенный модуль, выключенная галерея и не выбранный альбом — 409', async () => {
    const setUploads = (data: Record<string, unknown>) =>
      ctx.prisma.weddingModule.update({
        where: { weddingId_moduleKey: { weddingId: ours, moduleKey: 'GUEST_UPLOADS' } },
        data,
      });

    await setUploads({ enabled: false });
    expect((await post(tokenA)).status).toBe(409);
    await setUploads({ enabled: true, config: { albumId: null } });
    expect((await post(tokenA)).status).toBe(409);
    await setUploads({ config: { albumId } });
    await ctx.prisma.weddingModule.update({
      where: { weddingId_moduleKey: { weddingId: ours, moduleKey: 'GALLERY' } },
      data: { enabled: false },
    });
    expect((await post(tokenA)).status).toBe(409);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
    expect(await storage.list(`weddings/${ours}`)).toEqual([]);
  });

  it('не фото — 422, слишком большой файл — 413', async () => {
    expect((await post(tokenA, Buffer.from('%PDF-1.7 x'), 'image/jpeg')).status).toBe(422);
    expect((await post(tokenA, Buffer.alloc(0))).status).toBe(422);
    const huge = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(20 * 1024 ** 2)]);
    expect((await post(tokenA, huge)).status).toBe(413);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('тело с типом JSON не повисает: 415 и без записей', async () => {
    const { status } = await post(tokenA, Buffer.from('{"a":1}'), 'application/json');

    expect(status).toBe(415);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
  });

  it('предел фото на приглашение; другое приглашение не затронуто', async () => {
    const asset = () => randomUUID();
    const ids = Array.from({ length: GUEST_PHOTOS_PER_INVITATION_LIMIT }, asset);
    await ctx.prisma.mediaAsset.createMany({
      data: ids.map((id) => ({
        id,
        weddingId: ours,
        storageKey: `weddings/${ours}/${id}`,
        mimeType: 'image/jpeg',
        sizeBytes: 1,
        width: 1,
        height: 1,
      })),
    });
    await ctx.prisma.galleryPhoto.createMany({
      data: ids.map((id) => ({
        weddingId: ours,
        albumId,
        mediaAssetId: id,
        moderationStatus: 'REJECTED' as const,
        uploadedByInvitationId: invitationA,
      })),
    });

    const blocked = await post(tokenA);
    const other = await post(tokenB);

    // отклонённые тоже считаются: предел защищает место
    expect(blocked.status).toBe(409);
    expect(other.status).toBe(201);
    expect((await mine(tokenA)).body.remaining).toBe(0);
  });

  it('общий предел альбома для фото гостей', async () => {
    const ids = Array.from({ length: GUEST_PHOTOS_PER_WEDDING_LIMIT }, () => randomUUID());
    await ctx.prisma.mediaAsset.createMany({
      data: ids.map((id) => ({
        id,
        weddingId: ours,
        storageKey: `weddings/${ours}/${id}`,
        mimeType: 'image/jpeg',
        sizeBytes: 1,
        width: 1,
        height: 1,
      })),
    });
    await ctx.prisma.galleryPhoto.createMany({
      data: ids.map((id) => ({ weddingId: ours, albumId, mediaAssetId: id })),
    });

    expect((await post(tokenA)).status).toBe(409);
    expect(await storage.list(`weddings/${ours}`)).toEqual([]);
  });

  it('повторная загрузка того же файла создаёт отдельное фото', async () => {
    const bytes = await jpegBytes(120, 90);

    const first = await post(tokenA, bytes);
    const second = await post(tokenA, bytes);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect((await mine(tokenA)).body.items).toHaveLength(2);
  });

  it('ссылку отозвали, пока файл обрабатывался: 404 и без записей и файлов', async () => {
    const put = storage.put.bind(storage);
    vi.spyOn(storage, 'put').mockImplementation(async (key, body, type) => {
      await put(key, body, type);
      await ctx.prisma.invitation.update({
        where: { id: invitationA },
        data: { status: 'REVOKED' },
      });
    });

    const { status } = await post(tokenA);
    vi.restoreAllMocks();

    expect(status).toBe(404);
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
    expect(await storage.list(`weddings/${ours}`)).toEqual([]);
  });

  it('предел места на свадьбу действует и для гостей', async () => {
    const id = randomUUID();
    await ctx.prisma.mediaAsset.create({
      data: {
        id,
        weddingId: ours,
        storageKey: `weddings/${ours}/${id}`,
        mimeType: 'image/jpeg',
        sizeBytes: 10 * 1024 ** 3,
        width: 1,
        height: 1,
      },
    });

    expect((await post(tokenA)).status).toBe(409);
  });
});

describe('GET /guest/uploads', () => {
  it('гость видит только свои фото, с состояниями, и сколько ещё можно загрузить', async () => {
    const a1 = (await post(tokenA)).body;
    const a2 = (await post(tokenA)).body;
    const b1 = (await post(tokenB)).body;
    await ctx.prisma.galleryPhoto.update({
      where: { id: a2.id },
      data: { moderationStatus: 'APPROVED' },
    });
    await ctx.prisma.galleryPhoto.update({
      where: { id: a1.id },
      data: { moderationStatus: 'REJECTED' },
    });

    const { status, body, text } = await mine(tokenA);

    expect(status).toBe(200);
    expect(body.enabled).toBe(true);
    expect(body.remaining).toBe(GUEST_PHOTOS_PER_INVITATION_LIMIT - 2);
    expect(body.items.map((item) => [item.id, item.status])).toEqual([
      [a1.id, 'REJECTED'],
      [a2.id, 'APPROVED'],
    ]);
    expect(text).not.toContain(b1.id);
    expect(text).not.toContain('original');
    expect((await mine(tokenB)).body.items.map((item) => item.id)).toEqual([b1.id]);
  });

  it('при выключенной загрузке показывает enabled=false, но свои фото остаются видны', async () => {
    await post(tokenA);
    await ctx.prisma.weddingModule.update({
      where: { weddingId_moduleKey: { weddingId: ours, moduleKey: 'GUEST_UPLOADS' } },
      data: { enabled: false },
    });

    const { body } = await mine(tokenA);

    expect(body.enabled).toBe(false);
    expect(body.items).toHaveLength(1);
  });

  it('негодный токен — 404; приглашение другой свадьбы видит только свои фото', async () => {
    await post(tokenA);
    const foreign = createToken();
    await invite(theirs, foreign);

    expect((await get('/guest/uploads')).status).toBe(404);
    expect((await mine('garbage')).status).toBe(404);
    const result = await mine(foreign);
    expect(result.body).toMatchObject({ enabled: false, items: [] });
  });

  it('после удаления приглашения фото остаются у пары без автора', async () => {
    const { body } = await post(tokenA);

    await ctx.prisma.invitation.delete({ where: { id: invitationA } });

    const queue = await staffPhotos('?status=PENDING');
    expect(queue.map((photo) => photo.id)).toEqual([body.id]);
    expect(queue[0]?.uploadedBy).toBeNull();
    expect((await mine(tokenA)).status).toBe(404);
  });
});

describe('DELETE /guest/uploads/:photoId', () => {
  it('гость удаляет своё фото: запись и файлы убраны', async () => {
    const { body } = await post(tokenA);

    const response = await del(tokenA, body.id);

    expect(response.status).toBe(204);
    expect((await mine(tokenA)).body.items).toEqual([]);
    expect(await ctx.prisma.mediaAsset.count({ where: { weddingId: ours } })).toBe(0);
    expect(await storage.list(`weddings/${ours}`)).toEqual([]);
  });

  it('чужое фото — 404 и фото на месте', async () => {
    const { body } = await post(tokenB);

    expect((await del(tokenA, body.id)).status).toBe(404);
    expect((await mine(tokenB)).body.items).toHaveLength(1);
  });

  it('фото пары и несуществующее — 404', async () => {
    const photo = await ctx.prisma.mediaAsset.create({
      data: {
        weddingId: ours,
        storageKey: `weddings/${ours}/${randomUUID()}`,
        mimeType: 'image/jpeg',
        sizeBytes: 1,
        width: 1,
        height: 1,
      },
    });
    const staff = await ctx.prisma.galleryPhoto.create({
      data: { weddingId: ours, albumId, mediaAssetId: photo.id },
    });

    expect((await del(tokenA, staff.id)).status).toBe(404);
    expect((await del(tokenA, randomUUID())).status).toBe(404);
    expect((await del(tokenA, 'not-an-id')).status).toBe(404);
    expect(await ctx.prisma.galleryPhoto.count({ where: { id: staff.id } })).toBe(1);
  });

  it('без токена, с негодным и отозванным — 404', async () => {
    const { body } = await post(tokenA);
    await ctx.prisma.invitation.update({ where: { id: invitationA }, data: { status: 'REVOKED' } });

    expect((await del(undefined, body.id)).status).toBe(404);
    expect((await del('garbage', body.id)).status).toBe(404);
    expect((await del(tokenA, body.id)).status).toBe(404);
    expect(await ctx.prisma.galleryPhoto.count({ where: { id: body.id } })).toBe(1);
  });

  it('сбой удаления файла не ломает ответ', async () => {
    const { body } = await post(tokenA);
    vi.spyOn(storage, 'delete').mockRejectedValue(new Error('test storage failure'));

    expect((await del(tokenA, body.id)).status).toBe(204);
    vi.restoreAllMocks();
    expect(await ctx.prisma.galleryPhoto.count({ where: { weddingId: ours } })).toBe(0);
  });
});

describe('лимит запросов', () => {
  it('по приглашению: сверх лимита — 429, другое приглашение не затронуто', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < UPLOAD_REQUESTS_PER_TOKEN + 1; index += 1) {
      statuses.push((await mine(tokenA)).status);
    }

    expect(statuses.slice(0, UPLOAD_REQUESTS_PER_TOKEN)).not.toContain(429);
    expect(statuses.at(-1)).toBe(429);
    expect((await mine(tokenB)).status).toBe(200);
  });
});
