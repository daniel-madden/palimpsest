/**
 * PALIMPSEST — Dedicated Simulation Web Worker
 *
 * Runs PalimpsestSimulation completely off the UI thread and independently of
 * requestAnimationFrame / graphical refresh rates. Uses a monotonic loop token
 * to guarantee rapid Play/Pause interactions never spawn duplicate timers.
 */

import { exportMetricsToCSV } from '../engine/observer.ts';
import { runAllSelfTests } from '../engine/selfTests.ts';
import {
  PalimpsestSimulation,
  runLockedExperimentSuite,
  validateConfig,
  verifyDeterministicReplay,
} from '../engine/simulation.ts';
import {
  DEFAULT_CONFIG,
  SOFTWARE_VERSION,
  type ExperimentSuiteResult,
  type SimulationConfig,
} from '../engine/types.ts';
import type { MainToWorkerMessage, SimulationSpeed, WorkerToMainMessage } from './protocol.ts';

let sim: PalimpsestSimulation = new PalimpsestSimulation(DEFAULT_CONFIG);
let lastSuiteResult: ExperimentSuiteResult | null = null;
let isPlaying = false;
let speed: SimulationSpeed = 'normal';
let timerId: ReturnType<typeof setTimeout> | null = null;
let activeLoopId = 0;

function post(msg: WorkerToMainMessage): void {
  self.postMessage(msg);
}

function stopLoop(): void {
  isPlaying = false;
  activeLoopId += 1;
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

function getScheduleParams(currentSpeed: SimulationSpeed): {
  intervalMs: number;
  stepsPerBatch: number;
  maxVisualEvents: number;
} {
  switch (currentSpeed) {
    case 'slow':
      return { intervalMs: 1000, stepsPerBatch: 1, maxVisualEvents: 1 };
    case 'normal':
      return { intervalMs: 220, stepsPerBatch: 1, maxVisualEvents: 1 };
    case 'fast':
      return { intervalMs: 65, stepsPerBatch: 10, maxVisualEvents: 4 };
    case 'max':
      return { intervalMs: 25, stepsPerBatch: 100, maxVisualEvents: 6 };
  }
}

function scheduleTick(loopId: number): void {
  if (!isPlaying || loopId !== activeLoopId) return;

  if (sim.getIsComplete()) {
    stopLoop();
    post({
      type: 'SNAPSHOT',
      snapshot: sim.getSnapshot(),
      visualEvents: [],
      isPlaying: false,
      activeLoopId,
    });
    return;
  }

  const { intervalMs, stepsPerBatch, maxVisualEvents } = getScheduleParams(speed);
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }

  timerId = setTimeout(() => {
    timerId = null;
    if (!isPlaying || loopId !== activeLoopId) return;
    try {
      const res = sim.stepMany(stepsPerBatch, maxVisualEvents);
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
        activeLoopId,
      });
      if (isPlaying && loopId === activeLoopId) {
        scheduleTick(loopId);
      }
    } catch (err) {
      stopLoop();
      post({
        type: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
        recoverable: true,
      });
    }
  }, intervalMs);
}

function initSimulation(config: SimulationConfig): void {
  stopLoop();
  lastSuiteResult = null;
  const validation = validateConfig(config);
  if (!validation.valid) {
    const firstErr = Object.entries(validation.errors)
      .map(([k, v]) => `${k}: ${v}`)
      .join('; ');
    post({
      type: 'ERROR',
      message: `Invalid simulation configuration — ${firstErr}`,
      recoverable: true,
    });
    return;
  }
  sim = new PalimpsestSimulation(validation.sanitized);
  post({
    type: 'SNAPSHOT',
    snapshot: sim.getSnapshot(),
    visualEvents: [],
    isPlaying: false,
    activeLoopId,
  });
}

// Announce readiness immediately upon worker startup
post({
  type: 'WORKER_READY',
  version: SOFTWARE_VERSION,
  timestamp: Date.now(),
});

self.onmessage = (event: MessageEvent<MainToWorkerMessage>) => {
  const msg = event.data;
  try {
    switch (msg.type) {
      case 'PING':
        post({ type: 'PONG', requestId: msg.requestId, timestamp: Date.now() });
        break;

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
          activeLoopId,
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
          visualEvents: snap.recentInteractions.slice(-2),
          isPlaying: false,
          activeLoopId,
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
          visualEvents: snap.recentInteractions.slice(-2),
          isPlaying: false,
          activeLoopId,
        });
        break;
      }

      case 'PLAY': {
        // Always cancel any existing timer first so rapid Play clicks cannot create duplicate loops
        stopLoop();
        speed = msg.speed;
        if (!sim.getIsComplete()) {
          isPlaying = true;
          const myLoop = activeLoopId;
          // Emit immediate first step on Play so user sees instant responsiveness
          const { stepsPerBatch, maxVisualEvents } = getScheduleParams(speed);
          const firstCount = speed === 'slow' || speed === 'normal' ? 1 : stepsPerBatch;
          const res = sim.stepMany(firstCount, maxVisualEvents);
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
            activeLoopId,
          });
          if (isPlaying && myLoop === activeLoopId) {
            scheduleTick(myLoop);
          }
        } else {
          post({
            type: 'SNAPSHOT',
            snapshot: sim.getSnapshot(),
            visualEvents: [],
            isPlaying: false,
            activeLoopId,
          });
        }
        break;
      }

      case 'PAUSE':
        stopLoop();
        post({
          type: 'SNAPSHOT',
          snapshot: sim.getSnapshot(),
          visualEvents: [],
          isPlaying: false,
          activeLoopId,
        });
        break;

      case 'SET_SPEED':
        speed = msg.speed;
        if (isPlaying) {
          // Reschedule immediately under new cadence with fresh loop token
          const wasPlaying = isPlaying;
          stopLoop();
          if (wasPlaying && !sim.getIsComplete()) {
            isPlaying = true;
            scheduleTick(activeLoopId);
          }
        }
        break;

      case 'INTERVENE_DELETE_ARCHIVE':
        sim.interveneDeleteArchive(msg.fraction);
        post({
          type: 'SNAPSHOT',
          snapshot: sim.getSnapshot(),
          visualEvents: [],
          isPlaying,
          activeLoopId,
        });
        break;

      case 'INTERVENE_SCRAMBLE_ARCHIVE':
        sim.interveneScrambleArchive();
        post({
          type: 'SNAPSHOT',
          snapshot: sim.getSnapshot(),
          visualEvents: [],
          isPlaying,
          activeLoopId,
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
          activeLoopId,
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

      case 'SIMULATE_ERROR': {
        stopLoop();
        throw new Error(msg.reason || 'Simulated worker runtime error for recovery testing.');
      }
    }
  } catch (err) {
    stopLoop();
    post({
      type: 'ERROR',
      message: err instanceof Error ? err.message : String(err),
      recoverable: true,
    });
  }
};
