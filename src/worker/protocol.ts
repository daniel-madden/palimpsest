/**
 * PALIMPSEST — Typed Web Worker Message Protocol
 *
 * Isolates simulation execution from the main UI thread and browser frame rate.
 * Supports explicit readiness handshakes, calibrated playback speeds, and
 * recoverable error reporting.
 */

import type { SelfTestResult } from '../engine/selfTests.ts';
import type {
  ExperimentSuiteConfig,
  ExperimentSuiteResult,
  GenerationMetrics,
  ReproducibleExportBundle,
  SignalVisualEvent,
  SimulationConfig,
  SimulationSnapshot,
} from '../engine/types.ts';

/**
 * Calibrated human-observable playback modes:
 * - slow: 1 interaction / 1000 ms (step-by-step observation)
 * - normal: 1 interaction / 220 ms (~4.5 interactions/sec, watchable emergence)
 * - fast: 10 interactions / 65 ms (~150 interactions/sec)
 * - max: 100 interactions / 25 ms (rapid batch completion)
 */
export type SimulationSpeed = 'slow' | 'normal' | 'fast' | 'max';

export type MainToWorkerMessage =
  | { type: 'PING'; requestId: number }
  | { type: 'INIT'; config: SimulationConfig }
  | { type: 'STEP'; count: number }
  | { type: 'RUN_GENERATION' }
  | { type: 'RUN_TO_COMPLETION' }
  | { type: 'PLAY'; speed: SimulationSpeed }
  | { type: 'PAUSE' }
  | { type: 'SET_SPEED'; speed: SimulationSpeed }
  | { type: 'INTERVENE_DELETE_ARCHIVE'; fraction: number }
  | { type: 'INTERVENE_SCRAMBLE_ARCHIVE' }
  | { type: 'INTERVENE_FORCE_TURNOVER' }
  | { type: 'RUN_SUITE'; suiteConfig: ExperimentSuiteConfig }
  | { type: 'VERIFY_REPLAY'; config: SimulationConfig }
  | { type: 'RUN_SELF_TESTS' }
  | { type: 'REQUEST_EXPORT'; format: 'json' | 'csv' | 'contrasts_csv' }
  | { type: 'SIMULATE_ERROR'; reason: string };

export type WorkerToMainMessage =
  | {
      type: 'WORKER_READY';
      version: string;
      timestamp: number;
    }
  | {
      type: 'PONG';
      requestId: number;
      timestamp: number;
    }
  | {
      type: 'SNAPSHOT';
      snapshot: SimulationSnapshot;
      visualEvents: SignalVisualEvent[];
      isPlaying: boolean;
      activeLoopId: number;
    }
  | {
      type: 'GENERATION_COMPLETED';
      metrics: GenerationMetrics;
      snapshot: SimulationSnapshot;
    }
  | {
      type: 'SUITE_PROGRESS';
      completedTrials: number;
      totalTrials: number;
      label: string;
    }
  | {
      type: 'SUITE_COMPLETE';
      result: ExperimentSuiteResult;
    }
  | {
      type: 'REPLAY_VERIFIED';
      identical: boolean;
      mismatchReason: string | null;
      generationsChecked: number;
    }
  | {
      type: 'SELF_TEST_PROGRESS';
      completed: number;
      total: number;
      result: SelfTestResult;
    }
  | {
      type: 'SELF_TESTS_COMPLETE';
      results: SelfTestResult[];
    }
  | {
      type: 'EXPORT_READY';
      format: 'json' | 'csv' | 'contrasts_csv';
      filename: string;
      content: string;
      bundle?: ReproducibleExportBundle;
    }
  | {
      type: 'ERROR';
      message: string;
      recoverable: boolean;
    };
