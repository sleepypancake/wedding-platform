import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { assertValidKey, type FileStorage, type StoredObject } from './file-storage.js';

export interface S3Options {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

// Минимум, который нужен от клиента: в тестах его подменяет простая замена
export type S3Like = Pick<S3Client, 'send'>;

export function createS3Client(options: S3Options): S3Client {
  const config: S3ClientConfig = {
    endpoint: options.endpoint,
    region: options.region,
    credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    // адрес вида endpoint/bucket работает у R2, MinIO и самих S3
    forcePathStyle: true,
  };

  return new S3Client(config);
}

// Бакет закрытый: файлы читают по подписанным ссылкам провайдера (ADR-01)
export class S3Storage implements FileStorage {
  constructor(
    private readonly client: S3Like,
    private readonly bucket: string,
    // подпись считается локально, без сети; в тестах клиент-замена подписать не может
    private readonly presign: (command: GetObjectCommand, seconds: number) => Promise<string>,
  ) {}

  static create(options: S3Options): S3Storage {
    const client = createS3Client(options);

    return new S3Storage(client, options.bucket, (command, expiresIn) =>
      getSignedUrl(client, command, { expiresIn }),
    );
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertValidKey(key);
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    assertValidKey(key);
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      const bytes = await response.Body?.transformToByteArray();

      return bytes ? Buffer.from(bytes) : null;
    } catch (error) {
      if ((error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    assertValidKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async list(prefix: string): Promise<StoredObject[]> {
    assertValidKey(prefix);
    const found: StoredObject[] = [];
    let token: string | undefined;

    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          // префикс — каталог, а не часть имени
          Prefix: `${prefix.replace(/\/$/, '')}/`,
          ContinuationToken: token,
        }),
      );
      for (const item of page.Contents ?? []) {
        if (item.Key) {
          found.push({
            key: item.Key,
            size: item.Size ?? 0,
            modifiedAt: item.LastModified ?? new Date(0),
          });
        }
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);

    return found.sort((a, b) => a.key.localeCompare(b.key));
  }

  async readUrl(key: string, expiresAt: Date): Promise<string> {
    assertValidKey(key);
    const seconds = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 1000));

    return await this.presign(new GetObjectCommand({ Bucket: this.bucket, Key: key }), seconds);
  }
}
