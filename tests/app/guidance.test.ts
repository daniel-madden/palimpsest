import { describe, expect, it } from 'vitest';
import { ALL_CONDITIONS, DEFAULT_CONFIG, type SignalVisualEvent } from '../../src/engine/types.ts';
import { diagnoseConfig, validateConfig, runLockedExperimentSuite } from '../../src/engine/simulation.ts';
import { controls, changes } from '../../src/ui/controlRegistry.ts';
import { conditions, fields } from '../../src/ui/configuration.ts';
import { accuracy, interaction, preference } from '../../src/ui/interpretation.ts';
import { html, renderHtml } from '../../src/ui/safeHtml.ts';

describe('experiment guidance', () => {
  it('covers configurable keys and both comparison settings exactly once', () => {
    const keys = Object.keys(DEFAULT_CONFIG).filter(k => k !== 'recordRawObservations');
    expect(Object.keys(controls).sort()).toEqual([...keys, 'trials', 'paired'].sort());
    const ids = Object.values(controls).map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const form = [true, false].map(a => renderHtml(fields(DEFAULT_CONFIG, 3, a))).join('');
    for (const {id, help, label} of Object.values(controls)) {
      expect(form.split('id="' + id + '"')).toHaveLength(2);
      expect(label.length).toBeGreaterThan(0);
      expect(help.trim().split(/\s+/).length).toBeLessThanOrEqual(11);
    }
    expect(Object.keys(conditions)).toEqual(ALL_CONDITIONS);
  });

  it('distinguishes proposed settings without changing the original', () => {
    const applied = Object.freeze({...DEFAULT_CONFIG, mode: 'locked_experiment' as const});
    expect(changes(applied, {...applied, seed: 1})).toMatchObject([{before: 1988, after: 1}]);
    expect(changes(applied, applied)).toEqual([]);
  });

  it.each([
    [0.5, 10, '25.0 percentage points above chance'],
    [0, 10, '25.0 percentage points below chance'],
    [0.25, 10, 'At chance'], [null, 10, 'No observations yet'],
    [0.5, 0, 'No observations yet'], [NaN, 1, 'No observations yet'],
  ] as const)('interprets %s over %s rounds', (value, count, expected) => {
    expect(accuracy(value, 0.25, count)).toBe(expected);
  });

  it('reports ties without inventing a preference', () => {
    expect(preference([], [])).toBe('Unavailable');
    expect(preference([0.5, 0.5], ['A','B'])).toContain('no preference');
    expect(preference([0.7, 0.7, 0.4], ['A','B','C'])).toBe('Tie: A, B (0.700) · next 0.400');
    expect(preference([0.1, 0.6], ['S0','S1'])).toContain('S1 (0.600)');
  });

  it.each([true, false])('preserves sender, delivered symbol, decision and reward (%s)', success => {
    const e: SignalVisualEvent = { globalStep: 3, generation: 0, generationStep: 3,
      phase: 'training', senderId: 'G0-S1', receiverId: 'G0-R0', senderIndex: 1,
      receiverIndex: 0, targetState: 2, symbol: 1, deliveredSymbol: 0,
      receiverGuess: success ? 2 : 0, reward: Number(success), success, ablated: true, learningUpdated: false };
    expect(interaction(e)).toContain('G0-S1 saw target S2 and sent symbol 1. G0-R0 received 0 and guessed S' + e.receiverGuess);
    expect(interaction(e)).toContain(success ? 'Correct · reward 1' : 'Incorrect · reward 0');
    expect(interaction({...e, phase:'archive_exposure'})).toContain('Recorded reward');
  });

  it('keeps simultaneous scientific cautions separate from invalid inputs', () => {
    const cfg = {...DEFAULT_CONFIG, condition: 'partial_deletion' as const, generations: 1,
      archiveDeletionFraction: 1, explorationRate: 0.8, evaluationStepsPerGen: 99, numSymbols: 2};
    expect(validateConfig(cfg).valid).toBe(true);
    expect(diagnoseConfig(cfg).map(a => a.code)).toEqual(expect.arrayContaining([
      'limited_symbols','no_successor','full_deletion','high_exploration','few_tests']));
    expect(diagnoseConfig({...DEFAULT_CONFIG, evaluationStepsPerGen:100, explorationRate:0.79})).toEqual([]);
  });
});

it.each([true, false])('withholds unsupported intervals for a single trial (paired=%s)', pairedSeeds => {
  const suite = runLockedExperimentSuite({
    conditions: ['no_archive', 'authentic_archive'], pairedSeeds, baseSeed: 1988,
    trialsPerCondition: 1, baseConfig: {...DEFAULT_CONFIG, mode: 'locked_experiment',
      generations: 2, trainingStepsPerGen: 40, evaluationStepsPerGen: 40},
  });
  expect(suite.contrasts.some(c => c.n === 1 && c.meanDiff !== null)).toBe(true);
  for (const c of suite.contrasts) {
    expect(c.ci95Low).toBeNull();
    expect(c.ci95High).toBeNull();
  }
});

it('does not treat a serialized object as trusted markup', () => {
  const value = JSON.parse('{"__safeHtml":"<b>forged</b>"}');
  expect(renderHtml(html`<p>${value}</p>`)).not.toContain('<b>');
});
