import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const srcPath = decodeURIComponent(
  new URL('./src', (import.meta as ImportMeta & { url: string }).url).pathname
).replace(/^\/([A-Za-z]:)/, '$1');

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['three'],
    alias: {
      '@': srcPath,
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
