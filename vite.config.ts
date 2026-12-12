import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// App version shown in the UI, taken from package.json at build time.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [svelte()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  base: './',
  server: { proxy: { '/api/wishes': process.env.WISH_PROXY_TARGET || 'http://127.0.0.1:8787' } },
  test: { include: ['src/**/*.test.ts'] },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) =>
          id.includes('/three/') || id.includes('/@threlte/') ? 'scene' : undefined,
      },
    },
  },
});
