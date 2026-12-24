import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // http-proxy pipes responses, so the SSE streams under /api arrive event by event.
      '/api': { target: 'http://localhost:8080', changeOrigin: true },
      '/ws': { target: 'ws://localhost:1234', ws: true, changeOrigin: true },
    },
  },
  build: {
    // The board chunk (Konva + Yjs + provider) is ~520 kB but loads only when a board is opened.
    chunkSizeWarningLimit: 600,
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
