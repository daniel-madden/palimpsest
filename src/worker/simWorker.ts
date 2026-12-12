/**
 * PALIMPSEST — Dedicated Simulation Web Worker
 *
 * Runs PalimpsestSimulation completely off the UI thread and independently of
 * requestAnimationFrame / graphical refresh rates. Visualization receives only
 * read-only snapshots and compact visual event batches.
 */

import { exportMetricsToCSV } from '../engine/observer.ts';
import { runAllSelfTests } from '../engine/selfTests.ts';
import {
  PalimpsestSimulation,
  runLockedExperimentSuite,
  verifyDeterministicReplay,
} from '../engine/simulation.ts';
import {
  DEFAULT_CONFIG,
  type ExperimentSuiteResult,
  type SimulationConfig,
} from '../engine/types.ts';
import type { MainToWorkerMessage, SimulationSpeed, WorkerToMainMessage } from './protocol.ts';

let sim: PalimpsestSimulation = new PalimpsestSimulation(DEFAULT_CONFIG);
let lastSuiteResult: ExperimentSuiteResult | null = null;
let isPlaying = false;
let speed: SimulationSpeed = 10;
let timerId: ReturnType<typeof setTimeout> | null = null;

function post(msg: WorkerToMainMessage): void {
  self.postMessage(msg);
}

function stopLoop(): void {
  isPlaying = false;
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

function scheduleTick(): void {
  if (!isPlaying) return;
  if (sim.getIsComplete()) {
    stopLoop();
    post({
      type: 'SNAPSHOT',
      snapshot: sim.getSnapshot(),
      visualEvents: [],
      isPlaying: false,
    });
    return;
  }

  // Independent fixed-interval stepping inside the worker (never tied to rAF)
  const intervalMs = speed === 1 ? 260 : speed === 10 ? 75 : speed === 50 ? 45 : 25;
  const stepsPerBatch = speed === 1 ? 1 : speed === 10 ? 4 : speed === 50 ? 25 : 160;

  timerId = setTimeout(() => {
    if (!isPlaying) return;
    try {
      const res = sim.stepMany(stepsPerBatch, speed === 1 ? 1 : 8);
      const snap = sim.getSnapshot();
      for (const gen of res.completedGenerations) {
        post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
      }
      if (res.isComplete) {
        stopLoop();
      }
      post({
        type: 'SNAPSHOT',
        snapshot: snap,
        visualEvents: res.visualEvents,
        isPlaying,
      });
      if (isPlaying) {
        scheduleTick();
      }
    } catch (err) {
      stopLoop();
      post({
        type: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, intervalMs);
}

function initSimulation(config: SimulationConfig): void {
  stopLoop();
  sim = new PalimpsestSimulation(config);
  post({
    type: 'SNAPSHOT',
    snapshot: sim.getSnapshot(),
    visualEvents: [],
    isPlaying: false,
  });
}

self.onmessage = (event: MessageEvent<MainToWorkerMessage>) => {
  const msg = event.data;
  try {
    switch (msg.type) {
      case 'INIT':
        initSimulation(msg.config);
        break;

      case 'STEP': {
        stopLoop();
        const res = sim.stepMany(Math.max(1, msg.count), 12);
        const snap = sim.getSnapshot();
        for (const gen of res.completedGenerations) {
          post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
        }
        post({
          type: 'SNAPSHOT',
          snapshot: snap,
          visualEvents: res.visualEvents,
          isPlaying: false,
        });
        break;
      }

      case 'RUN_GENERATION': {
        stopLoop();
        const completed = sim.runCurrentGeneration();
        const snap = sim.getSnapshot();
        if (completed) {
          post({ type: 'GENERATION_COMPLETED', metrics: completed, snapshot: snap });
        }
        post({
          type: 'SNAPSHOT',
          snapshot: snap,
          visualEvents: [],
          isPlaying: false,
        });
        break;
      }

      case 'RUN_TO_COMPLETION': {
        stopLoop();
        const all = sim.runToCompletion();
        const snap = sim.getSnapshot();
        for (const gen of all) {
          post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
        }
        post({
          type: 'SNAPSHOT',
          snapshot: snap,
          visualEvents: [],
          isPlaying: false,
        });
        break;
      }

      case 'PLAY':
        speed = msg.speed;
        if (!sim.getIsComplete()) {
          isPlaying = true;
          post({
            type: 'SNAPSHOT',
            snapshot: sim.getSnapshot(),
            visualEvents: [],
            isPlaying: true,
          });
          scheduleTick();
        }
        break;

      case 'PAUSE':
        stopLoop();
        post({
          type: 'SNAPSHOT',
          snapshot: sim.getSnapshot(),
          visualEvents: [],
          isPlaying: false,
        });
        break;

      case 'SET_SPEED':
        speed = msg.speed;
        break;

      case 'INTERVENE_DELETE_ARCHIVE':
        sim.interveneDeleteArchive(msg.fraction);
        post({
          type: 'SNAPSHOT',
          snapshot: sim.getSnapshot(),
          visualEvents: [],
          isPlaying,
        });
        break;

      case 'INTERVENE_SCRAMBLE_ARCHIVE':
        sim.interveneScrambleArchive();
        post({
          type: 'SNAPSHOT',
          snapshot: sim.getSnapshot(),
          visualEvents: [],
          isPlaying,
        });
        break;

      case 'INTERVENE_FORCE_TURNOVER': {
        const completed = sim.interveneForceTurnover();
        const snap = sim.getSnapshot();
        if (completed) {
          post({ type: 'GENERATION_COMPLETED', metrics: completed, snapshot: snap });
        }
        post({
          type: 'SNAPSHOT',
          snapshot: snap,
          visualEvents: [],
          isPlaying,
        });
        break;
      }

      case 'RUN_SUITE': {
        stopLoop();
        const result = runLockedExperimentSuite(
          msg.suiteConfig,
          (completedTrials, totalTrials, label) => {
            post({
              type: 'SUITE_PROGRESS',
              completedTrials,
              totalTrials,
              label,
            });
          },
        );
        lastSuiteResult = result;
        post({ type: 'SUITE_COMPLETE', result });
        break;
      }

      case 'VERIFY_REPLAY': {
        const check = verifyDeterministicReplay(msg.config);
        post({
          type: 'REPLAY_VERIFIED',
          identical: check.identical,
          mismatchReason: check.mismatchReason,
          generationsChecked: check.generationsChecked,
        });
        break;
      }

      case 'RUN_SELF_TESTS': {
        const results = runAllSelfTests((completed, total, result) => {
          post({
            type: 'SELF_TEST_PROGRESS',
            completed,
            total,
            result,
          });
        });
        post({
          type: 'SELF_TESTS_COMPLETE',
          results,
        });
        break;
      }

      case 'REQUEST_EXPORT': {
        const bundle = sim.buildExportBundle(
          sim.config.mode === 'locked_experiment' ? lastSuiteResult : null,
        );
        const stamp = `palimpsest_${bundle.mode}_s${bundle.seed}_${bundle.config.condition}`;
        if (msg.format === 'json') {
          post({
            type: 'EXPORT_READY',
            format: 'json',
            filename: `${stamp}.json`,
            content: JSON.stringify(bundle, null, 2),
            bundle,
          });
        } else {
          post({
            type: 'EXPORT_READY',
            format: 'csv',
            filename: `${stamp}.csv`,
            content: exportMetricsToCSV(bundle),
            bundle,
          });
        }
        break;
      }
    }
  } catch (err) {
    stopLoop();
    post({
      type: 'ERROR',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
