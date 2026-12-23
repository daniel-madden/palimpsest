// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { PalimpsestSimulation } from '../../src/engine/simulation.ts';
import { CONDITION_LABELS, DEFAULT_CONFIG } from '../../src/engine/types.ts';
import {
  isValidSavedResultEntry,
  ResultsStore,
  type SavedResultEntry,
} from '../../src/ui/resultsStore.ts';
import { buildResultsLibrarySafeHtml } from '../../src/ui/resultsView.ts';
import { html, raw, renderHtml, safeLabel, setSafeHtml } from '../../src/ui/safeHtml.ts';

function makeValidEntry(): SavedResultEntry {
  const sim = new PalimpsestSimulation({
    ...DEFAULT_CONFIG,
    generations: 1,
    trainingStepsPerGen: 40,
    evaluationStepsPerGen: 20,
    recordRawObservations: false,
  });
  const gens = sim.runToCompletion();
  const snap = sim.getSnapshot();
  return {
    id: 'run_valid_1988',
    experimentName: 'Valid Baseline Run',
    presetId: 'first_contact',
    executedAtIso: '2026-12-14T00:00:00.000Z',
    executionEnvironment: 'jsdom-test',
    kind: 'single_run',
    config: snap.config,
    generations: gens,
    genealogy: snap.genealogy,
    interventions: snap.interventions,
    finalAgents: snap.agents,
    suiteResult: null,
  };
}

describe('Phase 4 — safeHtml & Results Library XSS hardening (jsdom)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('escapes untrusted interpolations by default and blocks unknown/prototype label lookups', () => {
    const untrusted = '"><script>alert(1)</script>';
    const fragment = html`<div data-id="${untrusted}">${raw('<span>ok</span>')}${untrusted}</div>`;
    const rendered = renderHtml(fragment);
    expect(rendered).not.toContain('<script>');
    expect(rendered).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rendered).toContain('<span>ok</span>');

    expect(safeLabel(CONDITION_LABELS, 'no_archive', 'Fallback')).toBe(CONDITION_LABELS.no_archive);
    expect(safeLabel(CONDITION_LABELS, 'nonexistent_key', 'Unknown Condition')).toBe(
      'Unknown Condition',
    );
    expect(safeLabel(CONDITION_LABELS, 'toString', 'Unknown Condition')).toBe('Unknown Condition');
    expect(safeLabel(CONDITION_LABELS, '__proto__', 'Unknown Condition')).toBe('Unknown Condition');
  });

  it('safely renders a malicious SavedResultEntry with zero on* attributes, zero injected <img>, and no "undefined" text, while ResultsStore drops it on load', () => {
    const malicious = {
      id: 'evil" onmouseover="alert(1)" data-x="',
      experimentName: '"><img src=x onerror=alert(2)>',
      presetId: 'first_contact',
      executedAtIso: '2026-12-14T00:00:00.000Z',
      kind: 'single_run',
      config: {
        ...DEFAULT_CONFIG,
        condition: '<img src=x onerror=alert(1)>',
      },
      generations: [null, 7, 'x'],
      genealogy: [],
      interventions: [],
      finalAgents: [],
      suiteResult: null,
    } as unknown as SavedResultEntry;

    // 1. Direct rendering test (defense-in-depth even if storage validation is bypassed)
    const container = document.createElement('div');
    setSafeHtml(
      container,
      buildResultsLibrarySafeHtml({
        entries: [malicious],
        selectedResultId: null,
        compareResultIds: [],
      }),
    );

    const allElements = Array.from(container.querySelectorAll('*'));
    expect(allElements.length).toBeGreaterThan(0);

    for (const el of allElements) {
      for (const attr of Array.from(el.attributes)) {
        expect(attr.name.toLowerCase().startsWith('on')).toBe(false);
      }
    }

    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.querySelectorAll('script')).toHaveLength(0);
    expect(container.textContent).not.toContain('undefined');
    expect(container.textContent).toContain('Unknown Condition');

    // 2. ResultsStore validation MUST reject and drop the malicious entry on load
    expect(isValidSavedResultEntry(malicious)).toBe(false);

    const valid = makeValidEntry();
    localStorage.setItem('palimpsest.results.v1', JSON.stringify([malicious, valid]));

    const store = new ResultsStore();
    const loaded = store.list();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]!.id).toBe(valid.id);
  });

  it('rejects entries with out-of-range config, overlong arrays, or malformed elements', () => {
    const valid = makeValidEntry();
    expect(isValidSavedResultEntry(valid)).toBe(true);

    // Invalid ID characters / too long
    expect(isValidSavedResultEntry({ ...valid, id: 'bad id with spaces' })).toBe(false);
    expect(isValidSavedResultEntry({ ...valid, id: 'a'.repeat(65) })).toBe(false);

    // Invalid config (fails validateConfig)
    expect(
      isValidSavedResultEntry({
        ...valid,
        config: { ...valid.config, numStates: 99 },
      }),
    ).toBe(false);

    // Malformed agent snapshot (non-finite Q-value)
    expect(
      isValidSavedResultEntry({
        ...valid,
        finalAgents: [
          {
            ...valid.finalAgents[0]!,
            qTable: [Number.NaN],
          },
        ],
      }),
    ).toBe(false);

    // Unbounded generations array (> 32)
    expect(
      isValidSavedResultEntry({
        ...valid,
        generations: Array.from({ length: 40 }, () => valid.generations[0]!),
      }),
    ).toBe(false);
  });
});
