import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../../shared/config.js';
import { APP_CONFIG } from '../../shared/config.module.js';

// Хранение токена приглашения (ADR-02): AES-256-GCM.
// Формат: v1.<номер ключа>.<iv>.<тег>.<шифртекст>, части в base64url.
// Номер ключа оставляет место для поворота ключа: сейчас ключ один.
const FORMAT = 'v1';
const CURRENT_KEY_ID = '1';
const IV_LENGTH = 12;

export class TokenDecryptError extends Error {
  constructor() {
    // без подробностей: в них не должно оказаться ни токена, ни ключа
    super('Токен не расшифрован');
  }
}

const header = (keyId: string) => `${FORMAT}.${keyId}`;

export function encryptToken(key: Buffer, token: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  // заголовок входит в проверку подлинности: подменить версию или номер ключа нельзя
  cipher.setAAD(Buffer.from(header(CURRENT_KEY_ID)));
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);

  return [
    header(CURRENT_KEY_ID),
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptToken(key: Buffer, stored: string): string {
  try {
    const [format, keyId, iv, tag, encrypted, ...rest] = stored.split('.');
    if (
      format !== FORMAT ||
      keyId !== CURRENT_KEY_ID ||
      !iv ||
      !tag ||
      encrypted === undefined ||
      rest.length > 0
    ) {
      throw new TokenDecryptError();
    }

    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(header(keyId)));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));

    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new TokenDecryptError();
  }
}

@Injectable()
export class TokenCipher {
  private readonly key: Buffer;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.key = Buffer.from(config.INVITATION_TOKEN_KEY, 'base64');
  }

  encrypt(token: string): string {
    return encryptToken(this.key, token);
  }

  decrypt(stored: string): string {
    return decryptToken(this.key, stored);
  }
}
