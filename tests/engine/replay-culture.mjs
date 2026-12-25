// Use the production engine to check provenance, including every sampled action.
// Python independently checks the implied policies and statistical arithmetic.
import { intervene } from '../../src/engine/interventions.ts';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runStudy } from '../../src/engine/culture.ts';

const files = process.argv.slice(2);
assert(files.length, 'Supply at least one exported Culture Lab JSON file');
for (const file of files) {
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  const rerun = JSON.parse(
    JSON.stringify(
      saved.protocol === 'interventions-1' ? intervene(saved.design) : runStudy(saved.design),
    ),
  );
  assert(isDeepStrictEqual(saved, rerun), 'Replay mismatch in ' + file);
  console.log('Exact replay', file);
}
