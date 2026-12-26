// Same preset and seed schedule as scenario-sweep. Each history has two transitions.
import { getPresetById } from '../../src/ui/presets.ts';
import { PalimpsestSimulation } from '../../src/engine/simulation.ts';
import { paired } from '../../src/engine/transmission/core.ts';
import { scores, range, mean } from '../../src/engine/transmission/policy.ts';
import { SeededPRNG as RNG } from '../../src/engine/prng.ts';
for (const agents of [2, 6, 12])
  for (const rounds of [800, 1600, 3200, 6400, 10000]) {
    const config = {
      ...getPresetById('ancestral_memory').config,
      mode: 'locked_experiment',
      recordRawObservations: false,
      condition: 'authentic_archive',
      numSenders: agents,
      numReceivers: agents,
      trainingStepsPerGen: rounds,
    };
    const histories = range(20).map((i) => {
      const seed = RNG.deriveSeed(1988, 'suite_trial', i);
      const sim = new PalimpsestSimulation({ ...config, seed });
      const sampled = sim.runToCompletion();
      const pages = sim.getSnapshot().dictionary;
      const transitions = pages.slice(1).map((p, j) => scores(p, pages[0], pages[j]));
      return {
        seed,
        policies: pages.map(({ send, read }) => ({ send, read })),
        transitions,
        internal: transitions.at(-1).internal,
        incoming: mean(transitions.map((t) => t.parentIn)),
        outgoing: mean(transitions.map((t) => t.parentOut)),
        sampledFinal: sampled.at(-1).evalAccuracy,
        sampledCompatibility: mean(sampled.slice(1).map((x) => x.compatibilityWithPrev)),
      };
    });
    const stats = (k) => paired(histories.map((h) => h[k]));
    console.log(
      JSON.stringify({
        config,
        expectedRoundsPerAgent: rounds / agents,
        internal: stats('internal'),
        incoming: stats('incoming'),
        outgoing: stats('outgoing'),
        sampledFinal: stats('sampledFinal'),
        sampledCompatibility: stats('sampledCompatibility'),
        histories,
      }),
    );
  }
