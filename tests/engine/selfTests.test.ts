import { describe, expect, it } from 'vitest';
import { runAllSelfTests, SELF_TEST_DEFINITIONS } from '../../src/engine/selfTests.ts';

describe('Shared browser scientific self-tests', () => {
  it('executes all 9 genuine verification routines and passes every invariant', () => {
    const results = runAllSelfTests();
    expect(results.length).toBe(SELF_TEST_DEFINITIONS.length);
    for (const res of results) {
      expect(res.status, `${res.name} failed: ${res.observed}`).toBe('pass');
      expect(res.durationMs).not.toBeNull();
      expect(res.observed.length).toBeGreaterThan(10);
    }
  });
});
