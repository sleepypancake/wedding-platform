import { createClient, createConfig, getHealth } from '@wedding/api-client';

export const DEFAULT_API_URL = 'http://localhost:3000';

// Запрос идёт с сервера Next.js, адрес API в браузер не попадает.
export async function isApiAvailable(apiUrl = process.env.API_URL || DEFAULT_API_URL) {
  const client = createClient(createConfig({ baseUrl: apiUrl }));

  try {
    const { data } = await getHealth({ client, signal: AbortSignal.timeout(3000) });
    return data?.status === 'ok';
  } catch {
    return false;
  }
}
