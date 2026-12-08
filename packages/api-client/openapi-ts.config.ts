import { defineConfig } from '@hey-api/openapi-ts';

export default defineConfig({
  input: '../../apps/api/openapi.json',
  output: {
    path: 'src/generated',
    // импорты с расширением .js: пакет собирается как ESM для Node.js
    module: { extension: '.js' },
  },
  plugins: [
    '@hey-api/client-fetch',
    '@hey-api/typescript',
    '@hey-api/sdk',
    // отдельный вход @wedding/api-client/react-query (ADR-05)
    '@tanstack/react-query',
  ],
});
