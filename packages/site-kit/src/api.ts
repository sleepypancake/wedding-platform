import type { GuestInvitation, SubmitRsvpRequest } from '@wedding/contracts';

// Что страница приглашения узнаёт об исходе запроса к серверу сайта свадьбы. Браузер гостя
// к API не ходит (ADR-01): запросы идут на маршруты самого сайта, которые передают их в API.
export type InvitationResult =
  | { kind: 'ok'; invitation: GuestInvitation }
  // нет, отозвана или истекла — API не различает (ADR-01)
  | { kind: 'invalid-link' }
  // срок ответа прошёл или состав приглашения изменился
  | { kind: 'conflict' }
  // ответ неполный или не подходит к анкете
  | { kind: 'rejected' }
  | { kind: 'rate-limited' }
  | { kind: 'network-error' }
  | { kind: 'server-error' };

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface InvitationClientOptions {
  fetch: FetchLike;
  // маршруты сайта, по умолчанию /api/guest/...
  basePath?: string;
  timeoutMs?: number;
}

function classify(status: number): Exclude<InvitationResult['kind'], 'ok'> {
  if (status === 404) return 'invalid-link';
  if (status === 409) return 'conflict';
  if (status === 400) return 'rejected';
  if (status === 429) return 'rate-limited';
  return 'server-error';
}

export function createInvitationClient({
  fetch,
  basePath = '/api/guest',
  timeoutMs = 15_000,
}: InvitationClientOptions) {
  async function request(
    path: string,
    token: string,
    init: { method: string; body?: SubmitRsvpRequest },
  ): Promise<InvitationResult> {
    try {
      const response = await fetch(`${basePath}${path}`, {
        method: init.method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 200) {
        return { kind: 'ok', invitation: (await response.json()) as GuestInvitation };
      }
      return { kind: classify(response.status) };
    } catch {
      return { kind: 'network-error' };
    }
  }

  return {
    load: (token: string) => request('/invitation', token, { method: 'GET' }),
    submit: (token: string, body: SubmitRsvpRequest) =>
      request('/rsvp', token, { method: 'PUT', body }),
  };
}
