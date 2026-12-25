import { initial, intervene } from '../../src/engine/interventions.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const out = 'test-results/interventions';
mkdirSync(out, { recursive: true });
const results = [];
for (const seed of [1988, 3491, 4294967295])
  for (const rounds of [10, 100, 800, 4000]) {
    for (const config of [
      { study: 'channel', symbols: 2 },
      { study: 'channel', symbols: 4 },
      { study: 'ritual' },
      ...[1, 20, 200, 1000].map((interval) => ({ study: 'resume', interval })),
    ]) {
      const experiment = intervene({ ...initial, seed, rounds, ...config });
      const { design, trials, summary } = experiment;
      if (process.argv.includes('--audit')) {
        execFileSync('python3', ['-B', 'tests/audit_interventions.py', '-'], {
          input: JSON.stringify(experiment),
        });
      }
      for (const { baseline, branches } of trials) {
        const x = branches.map((b) => b.score);
        assert.equal(x[0], baseline);
        assert(x.every((v) => v >= 0 && v <= 1 + 1e-12));
        if (design.study === 'channel') {
          for (const b of branches) assert(b.score <= b.optimal + 1e-12 && b.optimal <= 1 + 1e-12);
          assert(Math.abs(x[3] - 0.25) < 1e-12);
          assert(x[2] <= 0.5 + 1e-12 && x[1] <= design.symbols / 4 + 1e-12);
        } else if (design.study === 'ritual') {
          assert.equal(x[3], baseline);
          assert(Math.abs(x[2] - (x[0] + x[1]) / 2) < 1e-12);
        } else {
          assert.equal(x[3], baseline);
          assert.deepEqual(branches[0].recovery, branches[3].recovery);
        }
      }
      results.push({ design, summary });
    }
  }
writeFileSync(out + '/sweep.json', JSON.stringify(results, null, 2));
console.log(
  results.length,
  'designs',
  results.length * initial.trials,
  'trials including paired histories',
);
