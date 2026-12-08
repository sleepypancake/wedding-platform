import { createClient, createConfig } from '@wedding/api-client';

export const apiClient = createClient(
  createConfig({ baseUrl: new URL('/api', window.location.origin).toString() }),
);
