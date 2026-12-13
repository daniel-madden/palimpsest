/**
 * PALIMPSEST — Live Browser Worker Communication Self-Test
 *
 * Spawns an isolated SimulationTransport instance (inline Web Worker with
 * automatic fallback detection), verifies readiness handshake, PING/PONG,
 * INIT, STEP, PLAY, PAUSE, RUN_TO_COMPLETION, and recoverable ERROR reporting,
 * then terminates cleanly.
 */

import {
  WORKER_SELF_TEST_DEFINITION,
  type SelfTestResult,
} from '../engine/selfTests.ts';
import { DEFAULT_CONFIG } from '../engine/types.ts';
import type { WorkerToMainMessage } from '../worker/protocol.ts';
import { SimulationTransport } from '../worker/simTransport.ts';

export async function runBrowserWorkerSelfTest(): Promise<SelfTestResult> {
  const t0 = performance.now();
  const def = WORKER_SELF_TEST_DEFINITION;

  return new Promise<SelfTestResult>((resolve) => {
    let transport: SimulationTransport | null = null;
    let settled = false;

    const finish = (res: SelfTestResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      transport?.terminate();
      transport = null;
      resolve(res);
    };

    const timeout = setTimeout(() => {
      finish({
        ...def,
        status: 'fail',
        observed: 'Simulation transport communication check timed out after 5,000 ms.',
        diagnostic: 'Did not complete INIT/STEP/PLAY/PAUSE/ERROR round-trip in time.',
        durationMs: Math.round((performance.now() - t0) * 10) / 10,
      });
    }, 5000);

    try {
      transport = new SimulationTransport({ readyTimeoutMs: 1200 });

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

      transport.onerror = (err) => {
        finish({
          ...def,
          status: 'error',
          observed: `Simulation transport raised uncaught error: ${err.message}`,
          diagnostic: err.message,
          durationMs: Math.round((performance.now() - t0) * 10) / 10,
        });
      };

      transport.onmessage = (event: MessageEvent<WorkerToMainMessage>) => {
        const msg = event.data;

        if (stage === 'await_ready' && msg.type === 'WORKER_READY') {
          stages.push('READY');
          stage = 'await_pong';
          transport?.postMessage({ type: 'PING', requestId: 1 });
          return;
        }

        if (stage === 'await_pong' && msg.type === 'PONG' && msg.requestId === 1) {
          stages.push('PONG');
          stage = 'await_init';
          transport?.postMessage({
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
          transport?.postMessage({ type: 'STEP', count: 1 });
          return;
        }

        if (stage === 'await_step' && msg.type === 'SNAPSHOT' && msg.snapshot.globalStep === 1) {
          stages.push('STEP(step=1)');
          stage = 'await_play';
          transport?.postMessage({ type: 'PLAY', speed: 'normal' });
          return;
        }

        if (stage === 'await_play' && msg.type === 'SNAPSHOT' && msg.isPlaying) {
          stages.push(`PLAY(step=${msg.snapshot.globalStep})`);
          stage = 'await_pause';
          transport?.postMessage({ type: 'PAUSE' });
          return;
        }

        if (stage === 'await_pause' && msg.type === 'SNAPSHOT' && !msg.isPlaying) {
          stages.push('PAUSE');
          stage = 'await_complete';
          transport?.postMessage({ type: 'RUN_TO_COMPLETION' });
          return;
        }

        if (stage === 'await_complete' && msg.type === 'SNAPSHOT' && msg.snapshot.isComplete) {
          stages.push(`COMPLETE(step=${msg.snapshot.globalStep})`);
          stage = 'await_error';
          transport?.postMessage({
            type: 'SIMULATE_ERROR',
            reason: 'Self-test controlled error check',
          });
          return;
        }

        if (stage === 'await_error' && msg.type === 'ERROR' && msg.recoverable) {
          stages.push('ERROR_RECOVERABLE');
          const info = transport?.getInfo();
          const modeLabel =
            info?.mode === 'main_thread_fallback'
              ? `main-thread fallback (${info.fallbackReason ?? 'workers blocked'})`
              : 'dedicated inline Web Worker';
          finish({
            ...def,
            status: 'pass',
            observed: `Full live round-trip succeeded via ${modeLabel}: ${stages.join(' → ')}.`,
            durationMs: Math.round((performance.now() - t0) * 10) / 10,
          });
        }
      };
    } catch (err) {
      finish({
        ...def,
        status: 'error',
        observed: 'Failed to instantiate simulation transport.',
        diagnostic: err instanceof Error ? err.message : String(err),
        durationMs: Math.round((performance.now() - t0) * 10) / 10,
      });
    }
  });
}
