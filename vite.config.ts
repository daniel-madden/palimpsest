import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  worker: {
    format: 'iife',
  },
  server: {
    cors: true,
    headers: {
      'Cache-Control': 'no-store',
    },
  },
  preview: {
    cors: true,
    headers: {
      'Cache-Control': 'no-store',
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
