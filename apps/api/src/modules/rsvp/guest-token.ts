// Токен приглашения приходит только в заголовке Authorization: Bearer <токен> (ADR-01):
// ни в адресе запроса, ни в теле его нет, значит, нет и в журналах.
const BEARER = /^Bearer ([A-Za-z0-9_-]{43})$/;

export function bearerToken(authorization: string | undefined): string | null {
  return BEARER.exec(authorization ?? '')?.[1] ?? null;
}
