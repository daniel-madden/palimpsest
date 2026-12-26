// Standalone resource observations. These are measurements, not timing assertions.
import { performance } from 'node:perf_hooks';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { defaults } from '../../src/engine/transmission/core.ts';
import { catalog, steps } from '../../src/engine/transmission/index.ts';
for (const study of Object.keys(catalog)) {
  const design = {
    ...defaults,
    study,
    trials: 1,
    rounds: 10000,
    practice: study === 'confluence' ? 800 : 4000,
    agents: ['analog', 'repair'].includes(study) ? 1 : 12,
    generations: 6,
    capacity: 400,
    exposure: 400,
    centers: 20,
    screen: study === 'confluence' ? 1 : 0,
  };
  const start = performance.now();
  let longest = 0,
    peak = 0;
  const work = steps(design);
  for (;;) {
    const before = performance.now();
    const step = work.next();
    longest = Math.max(longest, performance.now() - before);
    peak = Math.max(peak, process.memoryUsage().heapUsed);
    if (step.done) {
      const bytes = Buffer.byteLength(JSON.stringify(step.value));
      assert(bytes < 64 * 1024 * 1024);
      console.log(
        JSON.stringify({
          design,
          bytes,
          heapBytesAtYields: peak,
          maxSliceMs: longest,
          elapsedMs: performance.now() - start,
        }),
      );
      break;
    }
  }
}
