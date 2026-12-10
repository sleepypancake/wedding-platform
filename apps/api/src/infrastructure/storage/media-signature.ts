import { createHmac, timingSafeEqual } from 'node:crypto';

// Подписи на ключе MEDIA_URL_KEY (ADR-01, ADR-03): ссылки на файлы драйвера local и отметки
// доступа к альбому с паролем, ключи предпросмотра сайта. У каждого назначения своя
// приставка: подпись одного не подходит к другому.
export type SignaturePurpose = 'media' | 'album' | 'preview';

export function keyBytes(base64Key: string): Buffer {
  return Buffer.from(base64Key, 'base64url');
}

export function sign(key: Buffer, purpose: SignaturePurpose, payload: string): string {
  return createHmac('sha256', key).update(`${purpose}:v1:${payload}`).digest('base64url');
}

export function verifySignature(
  key: Buffer,
  purpose: SignaturePurpose,
  payload: string,
  signature: string,
): boolean {
  const expected = Buffer.from(sign(key, purpose, payload));
  const actual = Buffer.from(signature);

  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Срок в секундах от начала эпохи: короче и однозначнее даты в адресе
export const toEpochSeconds = (date: Date) => Math.floor(date.getTime() / 1000);
