/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';

const PRODUCTION_CSP =
  "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; connect-src 'self'";

function buildCspPlugin(): Plugin {
  return {
    name: 'palimpsest-production-csp',
    apply: 'build',
    transformIndexHtml(htmlStr: string) {
      const metaTag = `<meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`;
      return htmlStr.replace(/<head>/i, `<head>\n    ${metaTag}`);
    },
  };
}

export default defineConfig({
  base: './',
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/engine/**/*.ts',
        'src/ui/resultsStore.ts',
        'src/ui/transmission.ts',
        'src/ui/dictionary.ts',
        'src/ui/culture.ts',
        'src/worker/cultureWorker.ts',
        'src/ui/resultsView.ts',
        'src/ui/presets.ts',
        'src/ui/inspector.ts',
        'src/ui/safeHtml.ts',
        'src/worker/simRuntime.ts',
        'src/worker/simTransport.ts',
      ],
    },
  },
  plugins: [buildCspPlugin()],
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
