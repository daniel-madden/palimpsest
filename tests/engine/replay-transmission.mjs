import { probe } from '../../src/engine/transmission/dictionary.ts';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { run } from '../../src/engine/transmission/index.ts';
import { PalimpsestSimulation } from '../../src/engine/simulation.ts';
import { scores } from '../../src/engine/transmission/policy.ts';
import { SOFTWARE_VERSION } from '../../src/engine/types.ts';
const file = process.argv[2];
assert(statSync(file).size < 64 * 1024 * 1024);
const report = JSON.parse(readFileSync(file, 'utf8'));
if (report.schema === 'dictionary-1') {
  const sim = new PalimpsestSimulation(report.config);
  const { threshold, min } = report.settings;
  assert(
    Number.isFinite(threshold) &&
      threshold >= 0 &&
      threshold <= 1 &&
      Number.isInteger(min) &&
      min >= 1 &&
      min <= 10000,
  );
  assert(report.pages.length >= 1 && report.pages.length <= 20);
  let at = 0;
  for (const e of report.interventions) {
    assert(
      Number.isInteger(e.globalStep) &&
        e.globalStep >= at &&
        e.globalStep <= 280000 &&
        !sim.getIsComplete(),
    );
    sim.stepMany(e.globalStep - at, 0);
    at = e.globalStep;
    if (e.action === 'force_population_turnover') sim.interveneForceTurnover();
    else if (e.action === 'delete_archive_fraction')
      sim.interveneDeleteArchive(e.details.requestedFraction);
    else if (e.action === 'scramble_archive') sim.interveneScrambleArchive();
    else throw Error('Unknown intervention');
  }
  while (!sim.getIsComplete() && sim.getCompletedGenerations().length < report.pages.length) sim.step();
  const snap = sim.getSnapshot(),
    pages = snap.dictionary;
  const { g, t, m } = report.selected;
  assert(
    [g, t, m].every(Number.isInteger) &&
      g >= 0 &&
      g < pages.length &&
      t >= 0 &&
      t < snap.config.numStates &&
      m >= 0 &&
      m < snap.config.numSymbols,
  );
  assert.deepEqual(report, {
    selected: { g, t, m },
    probe: probe(pages, snap.config, g, t, m),
    schema: 'dictionary-1',
    engine: SOFTWARE_VERSION,
    interventions: snap.interventions,
    config: snap.config,
    settings: { threshold, min },
    pages,
    cross: pages.map((p, i) => scores(p, pages[0], pages[i - 1])),
  });
  console.log('Dictionary replay', pages.length);
} else {
  assert.equal(report.protocol, 'transmission-1');
  assert.equal(report.schema, 1);
  assert.deepEqual(report, JSON.parse(JSON.stringify(run(report.design))));
  console.log('Exact replay', report.design.study);
}
