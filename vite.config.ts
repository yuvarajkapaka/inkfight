import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Phaser alone is ~1.2 MB minified (330 KB gzip). It is lazy-loaded with
    // the sandbox/game routes, so the first page stays light.
    chunkSizeWarningLimit: 1400,
  },
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
  },
});
