import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths work on localhost and under a GitHub Pages project path.
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
  },
});
