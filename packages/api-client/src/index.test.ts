import { describe, expect, it } from 'vitest';
import { createClient, createConfig, getHealth } from './index.js';

describe('api-client', () => {
  it('запрашивает /health по заданному адресу API', async () => {
    const requested: string[] = [];
    const client = createClient(
      createConfig({
        baseUrl: 'http://api.example.test',
        fetch: async (input) => {
          requested.push(input instanceof Request ? input.url : String(input));
          return Response.json({ status: 'ok' });
        },
      }),
    );

    const { data } = await getHealth({ client });

    expect(requested).toEqual(['http://api.example.test/health']);
    expect(data).toEqual({ status: 'ok' });
  });
});
