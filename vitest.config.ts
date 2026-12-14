import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/engine/**/*.ts',
        'src/ui/resultsStore.ts',
        'src/ui/resultsView.ts',
        'src/ui/presets.ts',
        'src/ui/inspector.ts',
        'src/ui/safeHtml.ts',
        'src/worker/simRuntime.ts',
        'src/worker/simTransport.ts',
      ],
    },
  },
});
