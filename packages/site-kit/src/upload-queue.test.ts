import type { GuestUpload } from '@wedding/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { GalleryResult } from './gallery.js';
import { createUploadQueue, type UploadItem } from './upload-queue.js';

const photo = (id: string): GuestUpload => ({
  id,
  status: 'PENDING',
  uploadedAt: '2026-01-01T00:00:00Z',
  width: 1,
  height: 1,
  thumbUrl: '/media/x',
});
const file = (name: string, size = 10) => Object.assign(new Blob([new Uint8Array(size)]), { name });

function setup(results: GalleryResult<GuestUpload>[], maxBytes?: number) {
  const queue = [...results];
  const snapshots: (readonly UploadItem[])[] = [];
  const send = vi.fn(async (_file: Blob, onProgress: (fraction: number) => void) => {
    onProgress(0.5);
    return queue.shift() ?? { kind: 'ok' as const, data: photo('p') };
  });
  const upload = createUploadQueue({
    send,
    onChange: (items) => snapshots.push(items),
    maxBytes,
  });
  const last = () => snapshots.at(-1)!;

  return { upload, send, snapshots, last };
}

describe('очередь загрузки', () => {
  it('отправляет файлы по одному, у каждого свой прогресс и итог', async () => {
    const { upload, send, last, snapshots } = setup([
      { kind: 'ok', data: photo('p1') },
      { kind: 'ok', data: photo('p2') },
    ]);

    await upload.add([file('a.jpg'), file('b.jpg')]);

    expect(send).toHaveBeenCalledTimes(2);
    expect(last().map((item) => [item.name, item.state, item.progress])).toEqual([
      ['a.jpg', 'done', 1],
      ['b.jpg', 'done', 1],
    ]);
    expect(last()[1]?.result?.id).toBe('p2');
    // по ходу первый уже идёт, а второй ещё ждёт
    expect(
      snapshots.some((items) => items[0]?.state === 'uploading' && items[1]?.state === 'waiting'),
    ).toBe(true);
    expect(snapshots.some((items) => items[0]?.progress === 0.5)).toBe(true);
  });

  it('ошибка одного файла не останавливает остальные', async () => {
    const { upload, last } = setup([{ kind: 'unsupported' }, { kind: 'ok', data: photo('p2') }]);

    await upload.add([file('bad.pdf'), file('ok.jpg')]);

    expect(last().map((item) => [item.state, item.failure])).toEqual([
      ['failed', 'unsupported'],
      ['done', undefined],
    ]);
  });

  it('слишком большой файл отклоняется сразу, без отправки', async () => {
    const { upload, send, last } = setup([], 100);

    await upload.add([file('big.jpg', 101), file('small.jpg', 100)]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(last().map((item) => [item.state, item.failure])).toEqual([
      ['failed', 'too-large'],
      ['done', undefined],
    ]);
  });

  it.each(['conflict', 'not-found', 'rate-limited'] as const)(
    'после «%s» остальные файлы не отправляются и помечаются тем же',
    async (kind) => {
      const { upload, send, last } = setup([{ kind }]);

      await upload.add([file('a.jpg'), file('b.jpg'), file('c.jpg')]);

      expect(send).toHaveBeenCalledTimes(1);
      expect(last().map((item) => [item.state, item.failure])).toEqual([
        ['failed', kind],
        ['failed', kind],
        ['failed', kind],
      ]);
    },
  );

  it('неудавшийся файл можно отправить снова', async () => {
    const { upload, send, last } = setup([
      { kind: 'network-error' },
      { kind: 'ok', data: photo('p1') },
    ]);
    await upload.add([file('a.jpg')]);
    expect(last()[0]).toMatchObject({ state: 'failed', failure: 'network-error' });

    await upload.retry(last()[0]!.id);

    expect(send).toHaveBeenCalledTimes(2);
    expect(last()[0]).toMatchObject({ state: 'done', failure: undefined });
  });

  it('повтор не действует для готового и слишком большого файла', async () => {
    const { upload, send, last } = setup([{ kind: 'ok', data: photo('p1') }], 100);
    await upload.add([file('a.jpg'), file('big.jpg', 500)]);

    await upload.retry(last()[0]!.id);
    await upload.retry(last()[1]!.id);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('файлы, добавленные во время работы, встают в ту же очередь', async () => {
    const { upload, send, last } = setup([]);

    await Promise.all([upload.add([file('a.jpg')]), upload.add([file('b.jpg')])]);

    expect(send).toHaveBeenCalledTimes(2);
    expect(last().every((item) => item.state === 'done')).toBe(true);
  });

  it('убирает из списка завершённые и неотправляемые файлы', async () => {
    const { upload, last } = setup([{ kind: 'unsupported' }]);
    await upload.add([file('a.jpg')]);

    upload.dismiss(last()[0]!.id);

    expect(last()).toEqual([]);
  });
});
