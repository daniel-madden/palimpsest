/**
 * PALIMPSEST — Live Browser Worker Communication Self-Test
 *
 * Spawns a clean temporary simulation worker, verifies readiness handshake,
 * PING/PONG, INIT, STEP, PLAY, PAUSE, RUN_TO_COMPLETION, and recoverable ERROR
 * reporting, then terminates the temporary worker cleanly.
 */

import {
  WORKER_SELF_TEST_DEFINITION,
  type SelfTestResult,
} from '../engine/selfTests.ts';
import { DEFAULT_CONFIG } from '../engine/types.ts';
import type { WorkerToMainMessage } from '../worker/protocol.ts';

export async function runBrowserWorkerSelfTest(): Promise<SelfTestResult> {
  const t0 = performance.now();
  const def = WORKER_SELF_TEST_DEFINITION;

  if (typeof Worker === 'undefined') {
    return {
      ...def,
      status: 'error',
      observed: 'Web Workers are unavailable in this runtime environment.',
      durationMs: Math.round((performance.now() - t0) * 10) / 10,
    };
  }

  return new Promise<SelfTestResult>((resolve) => {
    let tempWorker: Worker | null = null;
    let settled = false;

    const finish = (res: SelfTestResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      tempWorker?.terminate();
      tempWorker = null;
      resolve(res);
    };

    const timeout = setTimeout(() => {
      finish({
        ...def,
        status: 'fail',
        observed: 'Worker communication check timed out after 5,000 ms.',
        diagnostic: 'Did not complete INIT/STEP/PLAY/PAUSE/ERROR round-trip in time.',
        durationMs: Math.round((performance.now() - t0) * 10) / 10,
      });
    }, 5000);

    try {
      tempWorker = new Worker(new URL('../worker/simWorker.ts', import.meta.url), {
        type: 'module',
      });

      const stages: string[] = [];
      let stage:
        | 'await_ready'
        | 'await_pong'
        | 'await_init'
        | 'await_step'
        | 'await_play'
        | 'await_pause'
        | 'await_complete'
        | 'await_error' = 'await_ready';

      tempWorker.onerror = (err) => {
        finish({
          ...def,
          status: 'error',
          observed: `Worker raised uncaught error: ${err.message}`,
          diagnostic: err.message,
          durationMs: Math.round((performance.now() - t0) * 10) / 10,
        });
      };

      tempWorker.onmessage = (event: MessageEvent<WorkerToMainMessage>) => {
        const msg = event.data;

        if (stage === 'await_ready' && msg.type === 'WORKER_READY') {
          stages.push('READY');
          stage = 'await_pong';
          tempWorker?.postMessage({ type: 'PING', requestId: 1 });
          return;
        }

        if (stage === 'await_pong' && msg.type === 'PONG' && msg.requestId === 1) {
          stages.push('PONG');
          stage = 'await_init';
          tempWorker?.postMessage({
            type: 'INIT',
            config: {
              ...DEFAULT_CONFIG,
              seed: 1001,
              numSenders: 1,
              numReceivers: 1,
              generations: 1,
              trainingStepsPerGen: 30,
              evaluationStepsPerGen: 30,
            },
          });
          return;
        }

        if (stage === 'await_init' && msg.type === 'SNAPSHOT' && msg.snapshot.globalStep === 0) {
          stages.push('INIT(step=0)');
          stage = 'await_step';
          tempWorker?.postMessage({ type: 'STEP', count: 1 });
          return;
        }

        if (stage === 'await_step' && msg.type === 'SNAPSHOT' && msg.snapshot.globalStep === 1) {
          stages.push('STEP(step=1)');
          stage = 'await_play';
          tempWorker?.postMessage({ type: 'PLAY', speed: 'normal' });
          return;
        }

        if (stage === 'await_play' && msg.type === 'SNAPSHOT' && msg.isPlaying) {
          stages.push(`PLAY(step=${msg.snapshot.globalStep})`);
          stage = 'await_pause';
          tempWorker?.postMessage({ type: 'PAUSE' });
          return;
        }

        if (stage === 'await_pause' && msg.type === 'SNAPSHOT' && !msg.isPlaying) {
          stages.push('PAUSE');
          stage = 'await_complete';
          tempWorker?.postMessage({ type: 'RUN_TO_COMPLETION' });
          return;
        }

        if (stage === 'await_complete' && msg.type === 'SNAPSHOT' && msg.snapshot.isComplete) {
          stages.push(`COMPLETE(step=${msg.snapshot.globalStep})`);
          stage = 'await_error';
          tempWorker?.postMessage({
            type: 'SIMULATE_ERROR',
            reason: 'Self-test controlled error check',
          });
          return;
        }

        if (stage === 'await_error' && msg.type === 'ERROR' && msg.recoverable) {
          stages.push('ERROR_RECOVERABLE');
          finish({
            ...def,
            status: 'pass',
            observed: `Full live worker round-trip succeeded: ${stages.join(' → ')}.`,
            durationMs: Math.round((performance.now() - t0) * 10) / 10,
          });
        }
      };
    } catch (err) {
      finish({
        ...def,
        status: 'error',
        observed: 'Failed to instantiate Web Worker.',
        diagnostic: err instanceof Error ? err.message : String(err),
        durationMs: Math.round((performance.now() - t0) * 10) / 10,
      });
    }
  });
}
