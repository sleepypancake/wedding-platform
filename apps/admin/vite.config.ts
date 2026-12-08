import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Админка ходит в API по /api того же origin: без CORS и без адреса API в бандле.
const proxy = {
  '/api': {
    target: process.env.API_URL || 'http://localhost:3000',
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
};

export default defineConfig({
  // в e2e-прогоне .env-файлы не загружаются
  envDir: process.env.WEDDING_NO_DOTENV ? false : undefined,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
});
