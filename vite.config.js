import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  build: {
    outDir: 'dist',
    target: 'es2019',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        memecoins: resolve(import.meta.dirname, 'memecoins.html'),
        goldai: resolve(import.meta.dirname, 'gold-ai.html'),
        affiliates: resolve(import.meta.dirname, 'affiliates.html'),
      },
    },
  },
});
