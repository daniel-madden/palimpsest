import { URL } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { EXPERIMENT_PRESETS, buildPresetSuiteConfig } from '../../src/ui/presets.ts';
import { PalimpsestSimulation, runLockedExperimentSuite } from '../../src/engine/simulation.ts';
import { defaults, runStudy } from '../../src/engine/culture.ts';
import { initial, intervene } from '../../src/engine/interventions.ts';
const digest = (x) =>
  createHash('sha256')
    .update(JSON.stringify(x, (k, v) => (k === 'exportedAtIso' ? undefined : v)))
    .digest('hex');
const values = {};
for (const p of EXPERIMENT_PRESETS) {
  const run = new PalimpsestSimulation(p.config);
  run.runToCompletion();
  values[p.id] = digest(run.buildExportBundle());
  if (p.comparisonSuite)
    values[p.id + 'Suite'] = digest(runLockedExperimentSuite(buildPresetSuiteConfig(p, p.config, 2)));
}
values.school = digest(runStudy({ ...defaults, study: 'school' }));
values.resume = digest(intervene({ ...initial, study: 'resume' }));
console.log(JSON.stringify(values, null, 2));
assert.deepEqual(values, JSON.parse(readFileSync(new URL('./de2b84a.json', import.meta.url))));
