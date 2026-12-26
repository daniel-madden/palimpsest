import { readFileSync } from 'node:fs';
import { defaults } from '../../src/engine/transmission/core.ts';
import { run } from '../../src/engine/transmission/index.ts';
const [, , study, path] = process.argv;
const override = path ? JSON.parse(readFileSync(path, 'utf8')) : {};
console.log(
  JSON.stringify(
    run({
      ...defaults,
      agents: ['repair', 'analog'].includes(study) ? 1 : defaults.agents,
      ...override,
      study,
    }),
  ),
);
