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
