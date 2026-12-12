/**
 * PALIMPSEST — Typed Web Worker Message Protocol
 *
 * Isolates simulation execution from the main UI thread and browser frame rate.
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

export type SimulationSpeed = 1 | 10 | 50 | 200;

export type MainToWorkerMessage =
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
  | { type: 'REQUEST_EXPORT'; format: 'json' | 'csv' };

export type WorkerToMainMessage =
  | {
      type: 'SNAPSHOT';
      snapshot: SimulationSnapshot;
      visualEvents: SignalVisualEvent[];
      isPlaying: boolean;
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
      format: 'json' | 'csv';
      filename: string;
      content: string;
      bundle?: ReproducibleExportBundle;
    }
  | {
      type: 'ERROR';
      message: string;
    };
