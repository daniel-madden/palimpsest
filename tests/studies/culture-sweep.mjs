// Run from the project root with Node.js 24.
import { mkdirSync, writeFileSync } from 'node:fs';
import { defaults, runStudy } from '../../src/engine/culture.ts';
import assert from 'node:assert/strict';
const folder = 'test-results/culture';
mkdirSync(folder, { recursive: true });
const rows = [];
for (const seed of [1988, 3491, 4294967295]) {
  for (const rounds of [100, 800, 4000]) {
    for (const budget of [1, 4, 8, 32]) {
      for (const study of ['daughter', 'school', 'museum']) {
        if (study === 'museum' && budget !== 8) continue;
        for (const cost of study === 'school' ? [0, 0.02, 0.15, 1] : [0.02]) {
          const d = { ...defaults, study, seed, rounds, budget, cost };
          const { instructor, summary, trials } = runStudy(d);
          assert.equal(summary[0].before, 0.25);
          if (study === 'school' && cost === 1) assert.equal(instructor.choice, 'No lessons');
          for (const t of trials) {
            for (const b of t.branches) {
              for (const p of [b.before, b.after, b.descendant]) {
                assert(p.compatibility >= 0 && p.compatibility <= 1 + 1e-12);
                assert(p.internal >= 0 && p.internal <= 1 + 1e-12);
              }
            }
          }
          rows.push({ ...d, choice: instructor?.choice, summary });
        }
      }
    }
  }
}
writeFileSync(folder + '/sweep.json', JSON.stringify(rows, null, 2));
console.log(
  rows.length,
  'designs',
  rows.length * defaults.trials,
  'paired histories including reused seeds',
);
