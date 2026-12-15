import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves this repository from /Apex-GP/.
  base: '/Apex-GP/',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./vendor/librecorsa/src', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
  },
});
