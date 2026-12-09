import { mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertValidKey, type FileStorage, type StoredObject } from './file-storage.js';
import { sign, toEpochSeconds, verifySignature } from './media-signature.js';

// Путь, по которому API отдаёт файлы драйвера local (MediaController)
export const MEDIA_ROUTE = '/media';

// Папка на диске: разработка, тесты, один сервер. Ссылки подписывает сам API.
export class LocalStorage implements FileStorage {
  private readonly root: string;

  constructor(
    dir: string,
    // ключ подписи ссылок; команде очистки файлов он не нужен
    private readonly urlKey: Buffer | null,
  ) {
    // относительный путь считается от каталога запуска
    this.root = resolve(dir);
  }

  // тип содержимого диску не нужен: его знает MediaController
  async put(key: string, body: Buffer): Promise<void> {
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    // сначала временный файл: недописанный файл не виден как готовый
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, body);
      await rename(temporary, path);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.pathOf(key));
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const path = this.pathOf(key);
    await rm(path, { force: true });
    // пустую папку фото убираем, остальное оставляем
    try {
      await rmdir(dirname(path));
    } catch {
      // папка не пуста или уже убрана
    }
  }

  async list(prefix: string): Promise<StoredObject[]> {
    const found: StoredObject[] = [];
    const walk = async (directory: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(directory, { withFileTypes: true });
      } catch (error) {
        if (isMissing(error)) return;
        throw error;
      }
      for (const entry of entries) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) {
          await walk(path);
        } else if (!entry.name.endsWith('.tmp')) {
          const info = await stat(path);
          found.push({
            key: relative(this.root, path).split(/[\\/]/).join('/'),
            size: info.size,
            modifiedAt: info.mtime,
          });
        }
      }
    };
    // префикс — каталог (по границе сегмента), а не часть имени
    await walk(this.pathOf(prefix.replace(/\/$/, '')));

    return found.sort((a, b) => a.key.localeCompare(b.key));
  }

  async readUrl(key: string, expiresAt: Date): Promise<string> {
    assertValidKey(key);
    if (!this.urlKey) throw new Error('Для ссылок на файлы нужен MEDIA_URL_KEY');
    const expires = toEpochSeconds(expiresAt);
    const signature = sign(this.urlKey, 'media', `${key}:${expires}`);

    return `${MEDIA_ROUTE}/${key}?exp=${expires}&sig=${signature}`;
  }

  // Защита от выхода за пределы папки: проверка ключа и проверка итогового пути
  private pathOf(key: string): string {
    assertValidKey(key);
    const path = resolve(this.root, key);
    const inside = relative(this.root, path);
    if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
      throw new Error('Недопустимый ключ файла');
    }

    return path;
  }
}

const isMissing = (error: unknown) =>
  (error as { code?: string } | null)?.code === 'ENOENT' ||
  (error as { code?: string } | null)?.code === 'ENOTDIR';

// Ссылка годится, если подпись верна и срок не вышел
export function verifyMediaUrl(
  urlKey: Buffer,
  key: string,
  expires: string | undefined,
  signature: string | undefined,
  now = new Date(),
): boolean {
  if (!expires || !signature || !/^\d{1,12}$/.test(expires)) return false;
  if (Number(expires) <= toEpochSeconds(now)) return false;

  return verifySignature(urlKey, 'media', `${key}:${expires}`, signature);
}
