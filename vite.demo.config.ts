import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Standalone 3D look demo (not part of the app bundle). Build: npm run demo:build
export default defineConfig({
  root: resolve(__dirname, 'demo'),
  base: './',
  publicDir: resolve(__dirname, 'public'),
  build: {
    outDir: resolve(__dirname, 'demo-dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'demo/index.html'),
        world: resolve(__dirname, 'demo/world.html'),
      },
    },
  },
});
