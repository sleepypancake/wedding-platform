import type { GuestUpload } from '@wedding/contracts';
import { UPLOAD_MAX_BYTES } from '@wedding/contracts';
import type { GalleryFailure, GalleryResult } from './gallery.js';

export type UploadState = 'waiting' | 'uploading' | 'done' | 'failed';

export interface UploadItem {
  id: number;
  name: string;
  state: UploadState;
  // доля отправленного, 0…1
  progress: number;
  failure?: GalleryFailure;
  result?: GuestUpload;
}

export interface UploadQueueOptions {
  send: (file: Blob, onProgress: (fraction: number) => void) => Promise<GalleryResult<GuestUpload>>;
  onChange: (items: readonly UploadItem[]) => void;
  maxBytes?: number;
}

// После этих исходов следующие файлы не отправляются: ответ будет тем же
const STOPS_QUEUE = new Set<GalleryFailure>(['conflict', 'not-found', 'rate-limited']);

// Очередь загрузки: файлы уходят по одному, у каждого свой прогресс и своя ошибка,
// неудавшийся можно отправить снова (ADR-02)
export function createUploadQueue({
  send,
  onChange,
  maxBytes = UPLOAD_MAX_BYTES,
}: UploadQueueOptions) {
  let items: UploadItem[] = [];
  const files = new Map<number, Blob>();
  let nextId = 1;
  let running = false;

  const publish = () => onChange(items.map((item) => ({ ...item })));
  const update = (id: number, patch: Partial<UploadItem>) => {
    items = items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    publish();
  };

  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      for (;;) {
        const next = items.find((item) => item.state === 'waiting');
        if (!next) break;
        update(next.id, { state: 'uploading', progress: 0, failure: undefined });
        const result = await send(files.get(next.id)!, (fraction) =>
          update(next.id, { progress: Math.min(1, Math.max(0, fraction)) }),
        );
        if (result.kind === 'ok') {
          files.delete(next.id);
          update(next.id, { state: 'done', progress: 1, result: result.data });
          continue;
        }
        update(next.id, { state: 'failed', failure: result.kind });
        if (STOPS_QUEUE.has(result.kind)) {
          for (const item of items.filter((candidate) => candidate.state === 'waiting')) {
            update(item.id, { state: 'failed', failure: result.kind });
          }
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    // Слишком большие файлы отклоняются сразу, без отправки
    add(added: readonly (Blob & { name?: string })[]): Promise<void> {
      for (const file of added) {
        const id = nextId++;
        const tooLarge = file.size > maxBytes;
        items = [
          ...items,
          {
            id,
            name: file.name ?? `photo-${id}`,
            state: tooLarge ? 'failed' : 'waiting',
            progress: 0,
            failure: tooLarge ? 'too-large' : undefined,
          },
        ];
        if (!tooLarge) files.set(id, file);
      }
      publish();
      return run();
    },

    retry(id: number): Promise<void> {
      const item = items.find((candidate) => candidate.id === id);
      if (item?.state !== 'failed' || !files.has(id)) return Promise.resolve();
      update(id, { state: 'waiting', progress: 0, failure: undefined });
      return run();
    },

    // убрать из списка завершённые и неотправляемые файлы
    dismiss(id: number): void {
      files.delete(id);
      items = items.filter((item) => item.id !== id || item.state === 'uploading');
      publish();
    },
  };
}

export type UploadQueue = ReturnType<typeof createUploadQueue>;
