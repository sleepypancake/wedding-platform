import { crc32, deflateSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';
import { COUPLE_EMAIL, PASSWORD } from './accounts';

export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // 401 — ожидаемый ответ без сессии, 404 на `/website` — «сайт ещё не подключён»;
    // браузер всё равно пишет о них в консоль
    const expected =
      message.text().includes('status of 401') ||
      (message.text().includes('status of 404') && message.location().url.endsWith('/website'));
    if (message.type() === 'error' && !expected) {
      errors.push(message.text());
    }
  });
  return errors;
}

export async function signIn(page: Page, password = PASSWORD, email = COUPLE_EMAIL): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Войти' }).click();
}

export async function expectHome(page: Page): Promise<void> {
  await expect(page.getByText(COUPLE_EMAIL)).toBeVisible();
}

// Однотонная PNG-картинка нужного размера: настоящее фото для загрузки без файлов в репозитории
export function solidPng(
  width: number,
  height: number,
  [r, g, b]: [number, number, number],
): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill([r, g, b]).flat())]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
