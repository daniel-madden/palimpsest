// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { computePairedContrasts } from '../../src/engine/metrics.ts';
import { SeededPRNG } from '../../src/engine/prng.ts';
import { PalimpsestSimulation, runLockedExperimentSuite } from '../../src/engine/simulation.ts';
import { DEFAULT_CONFIG, type SimulationConfig } from '../../src/engine/types.ts';
import {
  renderAgentInspectorHTML,
  renderAgentInspectorPanel,
  renderArchiveInspectorHTML,
  renderInteractionInspectorHTML,
  renderMatrixTable,
  renderSymbolMeaningPanel,
} from '../../src/ui/inspector.ts';
import {
  buildPresetSuiteConfig,
  EXPERIMENT_PRESETS,
  getPresetById,
  interpretCompletedRun,
  type PresetId,
} from '../../src/ui/presets.ts';
import { ResultsStore, type SavedResultEntry } from '../../src/ui/resultsStore.ts';

describe('Phase 5 — Engine edge coverage (PRNG, contrasts)', () => {
  it('handles SeededPRNG edge inputs and deterministicArgmax', () => {
    expect(SeededPRNG.normalizeSeed(Number.NaN)).toBe(0x9e3779b9);
    expect(SeededPRNG.normalizeSeed(0)).toBe(0x6d2b79f5);
    const rng = new SeededPRNG(123);
    expect(rng.nextInt(1)).toBe(0);
    expect(SeededPRNG.deterministicArgmax([0.2, 0.9, 0.9, 0.1], 0, 4)).toBe(1);
    expect(SeededPRNG.deterministicArgmax([0.1, 0.2, 0.8, 0.7], 2, 2)).toBe(0);
  });

  it('handles empty / single-condition / 1-gen null contrasts cleanly', () => {
    expect(
      computePairedContrasts({
        conditions: ['no_archive'],
        trials: [],
        pairedSeeds: true,
        baseSeed: 1,
      }),
    ).toEqual([]);

    const pairedEmpty = computePairedContrasts({
      conditions: ['no_archive', 'authentic_archive'],
      trials: [],
      pairedSeeds: true,
      baseSeed: 1,
    });
    expect(pairedEmpty).toHaveLength(4);
    expect(pairedEmpty.every((c) => c.n === 0 && c.meanDiff === null)).toBe(true);

    const unpairedEmpty = computePairedContrasts({
      conditions: ['no_archive', 'authentic_archive'],
      trials: [],
      pairedSeeds: false,
      baseSeed: 1,
    });
    expect(unpairedEmpty).toHaveLength(4);
    expect(unpairedEmpty.every((c) => c.n === 0 && c.meanDiff === null)).toBe(true);
  });
});

describe('Phase 5 — ResultsStore, Presets, and Inspector pure helpers coverage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists, reloads, retrieves, exports CSV & Contrasts CSV, and clears ResultsStore', () => {
    const suite = runLockedExperimentSuite({
      baseSeed: 1111,
      trialsPerCondition: 2,
      pairedSeeds: true,
      conditions: ['no_archive', 'authentic_archive'],
      baseConfig: {
        ...DEFAULT_CONFIG,
        generations: 2,
        trainingStepsPerGen: 60,
        evaluationStepsPerGen: 30,
        archiveCapacity: 40,
        archiveExposureSteps: 20,
        recordRawObservations: false,
      },
    });

    const store = new ResultsStore();
    const suiteEntry: SavedResultEntry = {
      id: 'suite_cov_1',
      experimentName: 'Coverage Suite',
      presetId: 'ancestral_memory',
      executedAtIso: '2026-12-14T00:00:00.000Z',
      executionEnvironment: 'vitest-jsdom',
      kind: 'locked_suite',
      config: suite.suiteConfig.baseConfig,
      generations: [],
      genealogy: [],
      interventions: [],
      finalAgents: [],
      suiteResult: suite,
    };

    store.save(suiteEntry);
    expect(store.list()).toHaveLength(1);
    expect(store.getById('suite_cov_1')?.experimentName).toBe('Coverage Suite');
    expect(store.exportCSV(suiteEntry)).toContain('suite_base_seed');
    const contrastsCsv = store.exportContrastsCSV(suiteEntry);
    expect(contrastsCsv).not.toBeNull();
    expect(contrastsCsv!).toContain('cohens_dz');

    // Reload from localStorage
    const reloaded = new ResultsStore();
    expect(reloaded.list()).toHaveLength(1);
    reloaded.clear();
    expect(reloaded.list()).toHaveLength(0);
  });

  it('exercises presets lookup, suite config builder, and all interpretCompletedRun branches', () => {
    expect(getPresetById('radio_silence').id).toBe('radio_silence');
    expect(getPresetById('nonexistent' as PresetId).id).toBe(EXPERIMENT_PRESETS[0]!.id);

    const preset = getPresetById('ancestral_memory');
    const suiteCfg = buildPresetSuiteConfig(preset, DEFAULT_CONFIG, 4, undefined, false);
    expect(suiteCfg.trialsPerCondition).toBe(4);
    expect(suiteCfg.pairedSeeds).toBe(false);
    expect(suiteCfg.conditions).toEqual(['no_archive', 'authentic_archive', 'direct_state_transfer']);

    // Empty generations
    expect(interpretCompletedRun(preset, [], 'tabular_q').headline).toContain('No evaluation data');

    // Fixed-policy control
    const fixedSim = new PalimpsestSimulation({
      ...getPresetById('demo_working_comm').config,
      recordRawObservations: false,
    });
    const fixedGens = fixedSim.runToCompletion();
    expect(
      interpretCompletedRun(getPresetById('demo_working_comm'), fixedGens, 'fixed_optimal_policy')
        .headline,
    ).toContain('Fixed-policy');

    // Tabular learning branches (strong, moderate, weak/chance)
    const baseGen = fixedGens[0]!;
    const strong = interpretCompletedRun(
      getPresetById('first_contact'),
      [{ ...baseGen, evalAccuracy: 0.92, ablatedAccuracy: 0.25, ablationDelta: 0.67 }],
      'tabular_q',
    );
    expect(strong.headline).toContain('Strong');

    const partial = interpretCompletedRun(
      getPresetById('first_contact'),
      [{ ...baseGen, evalAccuracy: 0.55, ablatedAccuracy: 0.25, ablationDelta: 0.3 }],
      'tabular_q',
    );
    expect(partial.headline).toContain('Partial');

    const weak = interpretCompletedRun(
      getPresetById('first_contact'),
      [{ ...baseGen, evalAccuracy: 0.26, ablatedAccuracy: 0.25, ablationDelta: 0.01 }],
      'tabular_q',
    );
    expect(weak.headline).toContain('chance');
  });

  it('renders matrix tables, agent/archive/interaction inspectors, and symbol-meaning panels cleanly', () => {
    const cfg: SimulationConfig = {
      ...DEFAULT_CONFIG,
      mode: 'sandbox',
      condition: 'authentic_archive',
      generations: 2,
      trainingStepsPerGen: 60,
      evaluationStepsPerGen: 30,
      archiveCapacity: 40,
      archiveExposureSteps: 20,
      recordRawObservations: false,
    };
    const sim = new PalimpsestSimulation(cfg);
    // Before Gen 0 completes
    const emptyHost = document.createElement('div');
    renderSymbolMeaningPanel(emptyHost, sim.getSnapshot(), null);
    expect(emptyHost.textContent).toContain('Not yet available');

    // Run Gen 0 -> enter archive_exposure in Gen 1 -> intervene -> complete
    sim.runCurrentGeneration();
    sim.interveneDeleteArchive(0.25);
    sim.stepMany(5);
    const midSnap = sim.getSnapshot();

    const archHtml = renderArchiveInspectorHTML(midSnap);
    expect(archHtml).toContain('Authentic Ancestral Archive');
    expect(archHtml).toContain('Active exposure');
    expect(archHtml).toContain('delete archive fraction');

    const sender = midSnap.agents.find((a) => a.role === 'sender')!;
    const receiver = midSnap.agents.find((a) => a.role === 'receiver')!;
    expect(renderAgentInspectorHTML(sender, midSnap.agents)).toContain('Sender Q-table');
    expect(renderAgentInspectorHTML(receiver, midSnap.agents)).toContain('Receiver Q-table');

    const lastEv = midSnap.recentInteractions[midSnap.recentInteractions.length - 1]!;
    const interHtml = renderInteractionInspectorHTML(lastEv, midSnap.config);
    expect(interHtml).toContain(lastEv.senderId);
    expect(interHtml).toContain('Tabular Q-update');

    sim.runToCompletion();
    const finalSnap = sim.getSnapshot();

    const matrixHost = document.createElement('div');
    renderSymbolMeaningPanel(matrixHost, finalSnap, 1);
    expect(matrixHost.textContent).toContain('Generation 1');
    expect(matrixHost.querySelectorAll('table.heatmap-table')).toHaveLength(2);

    const agentHost = document.createElement('div');
    let selectedId = '';
    renderAgentInspectorPanel(agentHost, finalSnap, receiver.id, (id) => {
      selectedId = id;
    });
    const sel = agentHost.querySelector<HTMLSelectElement>('#agent-inspector-select')!;
    sel.value = sender.id;
    sel.dispatchEvent(new Event('change'));
    expect(selectedId).toBe(sender.id);

    const table = renderMatrixTable({
      title: 'Test <Matrix>',
      rowLabels: ['S0'],
      colLabels: ['α'],
      matrix: [[0.85]],
      accent: 'blue',
    });
    expect(table).toContain('Test &lt;Matrix&gt;');
  });
});
