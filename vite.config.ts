import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves this repository from /Apex-GP/.
  base: '/Apex-GP/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
  },
});
