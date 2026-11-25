import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const api = { target: 'http://localhost:8080', changeOrigin: false };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/shorten': api,
      '/urls': api,
      '^/[a-zA-Z0-9-]{2,64}$': api,
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
});
