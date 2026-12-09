import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptToken,
  encryptToken,
  TokenDecryptError,
} from '../src/modules/invitations/token-cipher.js';
import { createToken } from '../src/shared/secret-token.js';

const key = randomBytes(32);

describe('шифрование токена приглашения', () => {
  it('расшифровывает то, что зашифровано', () => {
    const token = createToken();

    expect(decryptToken(key, encryptToken(key, token))).toBe(token);
  });

  it('не показывает токен в хранимом виде и каждый раз шифрует по-новому', () => {
    const token = createToken();
    const first = encryptToken(key, token);

    expect(first).not.toContain(token);
    expect(first).toMatch(/^v1\.1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(encryptToken(key, token)).not.toBe(first);
  });

  it('с другим ключом не расшифровывает', () => {
    const stored = encryptToken(key, createToken());

    expect(() => decryptToken(randomBytes(32), stored)).toThrow(TokenDecryptError);
  });

  it.each([
    ['подмену шифртекста', (parts: string[]) => [...parts.slice(0, 4), 'AAAA']],
    [
      'подмену тега',
      (parts: string[]) => [...parts.slice(0, 3), 'AAAAAAAAAAAAAAAAAAAAAA', parts[4]!],
    ],
    ['неизвестный номер ключа', (parts: string[]) => [parts[0]!, '2', ...parts.slice(2)]],
    ['неизвестную версию формата', (parts: string[]) => ['v2', ...parts.slice(1)]],
    ['лишнюю часть', (parts: string[]) => [...parts, 'x']],
    ['недостающую часть', (parts: string[]) => parts.slice(0, 4)],
  ])('замечает %s', (_case, tamper) => {
    const stored = encryptToken(key, createToken()).split('.');

    expect(() => decryptToken(key, tamper(stored).join('.'))).toThrow(TokenDecryptError);
  });

  it('не принимает мусор и пустую строку', () => {
    expect(() => decryptToken(key, '')).toThrow(TokenDecryptError);
    expect(() => decryptToken(key, 'test-token')).toThrow(TokenDecryptError);
  });

  it('в сообщении об ошибке нет токена', () => {
    const token = createToken();
    const stored = encryptToken(key, token);

    try {
      decryptToken(randomBytes(32), stored);
    } catch (error) {
      expect(String(error)).not.toContain(token);
    }
  });
});
