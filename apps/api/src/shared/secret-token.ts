import { createHash, randomBytes } from 'node:crypto';

// Токены сессий и ссылок: 32 случайных байта, в базе только хеш,
// поэтому утечка таблицы не даёт готовых cookie и ссылок
export const createToken = () => randomBytes(32).toString('base64url');

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
