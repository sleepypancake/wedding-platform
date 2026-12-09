// Хранилище файлов (ADR-01): положить, прочитать, удалить, выдать подписанную ссылку на чтение.
// Драйверов два: local (папка на диске) и s3. Остальной код видит только этот интерфейс.

export const FILE_STORAGE = Symbol('FILE_STORAGE');

export interface StoredObject {
  key: string;
  size: number;
  modifiedAt: Date;
}

export interface FileStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  // null — файла нет
  get(key: string): Promise<Buffer | null>;
  // удаление отсутствующего файла не ошибка
  delete(key: string): Promise<void>;
  // все файлы под префиксом; нужен команде очистки (ADR-05)
  list(prefix: string): Promise<StoredObject[]>;
  // ссылка на чтение, которая перестаёт работать в момент expiresAt
  readUrl(key: string, expiresAt: Date): Promise<string>;
}

export const MEDIA_VARIANTS = ['thumb', 'display', 'original'] as const;
export type MediaVariant = (typeof MEDIA_VARIANTS)[number];

// Гостю выдаются только эти варианты; оригинал — никогда (ADR-02, ADR-03)
export const PUBLIC_VARIANTS = ['thumb', 'display'] as const;
export type PublicVariant = (typeof PUBLIC_VARIANTS)[number];

// weddings/<weddingId>/<assetId>/<вариант>: свадьба — часть ключа, файлы разных свадеб
// не смешиваются и удаляются по префиксу (ADR-01)
export const assetPrefix = (weddingId: string, assetId: string) =>
  `weddings/${weddingId}/${assetId}`;

export const variantKey = (weddingId: string, assetId: string, variant: MediaVariant) =>
  `${assetPrefix(weddingId, assetId)}/${variant}`;

// Ключ — только безопасные сегменты: без «..», пустых частей и абсолютных путей
const KEY_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function isValidKey(key: string): boolean {
  const segments = key.split('/');

  return segments.length > 0 && segments.every((segment) => KEY_SEGMENT.test(segment));
}

export function assertValidKey(key: string): void {
  if (!isValidKey(key)) throw new Error('Недопустимый ключ файла');
}
