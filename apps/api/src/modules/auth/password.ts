import { hash, verify } from '@node-rs/argon2';

// Argon2id (алгоритм библиотеки по умолчанию), параметры OWASP — ADR-02
const OPTIONS = { memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password);
}
