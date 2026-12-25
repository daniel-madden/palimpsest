import { defineConfig } from 'vitest/config';

// Deliberately opt in while these regression contracts are red.
export default defineConfig({
  test: { include: ['tests/audit/*.probe.ts'], environment: 'jsdom' },
});
