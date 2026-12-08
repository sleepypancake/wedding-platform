import { createClient, createConfig } from '@wedding/api-client';

// status undefined — ответа не было вовсе
export class ApiError extends Error {
  readonly status: number | undefined;

  constructor(status: number | undefined) {
    super(`Запрос к API не выполнен (${status ?? 'нет ответа'})`);
    this.status = status;
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

export const apiClient = createClient(
  createConfig({ baseUrl: new URL('/api', window.location.origin).toString() }),
);

apiClient.interceptors.error.use((_error, response) => new ApiError(response?.status));
