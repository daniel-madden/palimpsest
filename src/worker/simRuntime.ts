/**
 * PALIMPSEST — Reusable Simulation Runtime Controller
 *
 * Single source of truth for simulation message handling, monotonic playback
 * scheduling, suite execution, exports, and self-tests. Executed inside the
 * dedicated Web Worker by default, and also used directly by SimulationTransport's
 * automatic non-blocking fallback if a host environment blocks Web Workers
 * (e.g., strict CSP, cross-origin proxy, or sandboxed preview iframe).
 */

import { exportContrastsToCSV, exportMetricsToCSV } from '../engine/observer.ts';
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

export class SimRuntime {
  private sim: PalimpsestSimulation = new PalimpsestSimulation(DEFAULT_CONFIG);
  private lastSuiteResult: ExperimentSuiteResult | null = null;
  private isPlaying = false;
  private speed: SimulationSpeed = 'normal';
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private activeLoopId = 0;
  private revision = 0;
  private disposed = false;
  private readonly postFn: (msg: WorkerToMainMessage) => void;
  private readonly deferHeavyTasks: boolean;

  constructor(
    postFn: (msg: WorkerToMainMessage) => void,
    options: { deferHeavyTasks?: boolean } = {},
  ) {
    this.postFn = postFn;
    this.deferHeavyTasks = Boolean(options.deferHeavyTasks);
  }

  public emitReady(): void {
    if (this.disposed) return;
    this.post({
      type: 'WORKER_READY',
      version: SOFTWARE_VERSION,
      timestamp: Date.now(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();
  }

  private post(msg: WorkerToMainMessage): void {
    if (this.disposed) return;
    this.postFn(msg);
  }

  private stopLoop(): void {
    this.isPlaying = false;
    this.activeLoopId += 1;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private getScheduleParams(currentSpeed: SimulationSpeed): {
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

  private scheduleTick(loopId: number): void {
    if (this.disposed || !this.isPlaying || loopId !== this.activeLoopId) return;

    if (this.sim.getIsComplete()) {
      this.stopLoop();
      this.post({
        type: 'SNAPSHOT',
        snapshot: this.sim.getSnapshot(),
        visualEvents: [],
        isPlaying: false,
        activeLoopId: this.activeLoopId,
      });
      return;
    }

    const { intervalMs, stepsPerBatch, maxVisualEvents } = this.getScheduleParams(this.speed);
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }

    this.timerId = setTimeout(() => {
      this.timerId = null;
      if (this.disposed || !this.isPlaying || loopId !== this.activeLoopId) return;
      try {
        const res = this.sim.stepMany(stepsPerBatch, maxVisualEvents);
        const snap = this.sim.getSnapshot();
        for (const gen of res.completedGenerations) {
          this.post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
        }
        if (res.isComplete) {
          this.stopLoop();
        }
        this.post({
          type: 'SNAPSHOT',
          snapshot: snap,
          visualEvents: res.visualEvents,
          isPlaying: this.isPlaying,
          activeLoopId: this.activeLoopId,
        });
        if (this.isPlaying && loopId === this.activeLoopId) {
          this.scheduleTick(loopId);
        }
      } catch (err) {
        this.stopLoop();
        this.post({
          type: 'ERROR',
          message: err instanceof Error ? err.message : String(err),
          recoverable: true,
        });
      }
    }, intervalMs);
  }

  private initSimulation(config: SimulationConfig): void {
    this.stopLoop();
    this.lastSuiteResult = null;
    const validation = validateConfig(config);
    if (!validation.valid) {
      const firstErr = Object.entries(validation.errors)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ');
      this.post({
        type: 'ERROR',
        message: `Invalid simulation configuration — ${firstErr}`,
        recoverable: true,
      });
      return;
    }
    this.revision++;
    this.sim = new PalimpsestSimulation(validation.sanitized);
    this.post({
      type: 'SNAPSHOT',
      snapshot: this.sim.getSnapshot(),
      visualEvents: [],
      isPlaying: false,
      activeLoopId: this.activeLoopId,
    });
  }

  private runMaybeDeferred(fn: () => void): void {
    if (this.deferHeavyTasks) {
      const revision = this.revision;
      setTimeout(() => {
        if (this.disposed || revision !== this.revision) return;
        try {
          fn();
        } catch (err) {
          this.stopLoop();
          this.post({
            type: 'ERROR',
            message: err instanceof Error ? err.message : String(err),
            recoverable: true,
          });
        }
      }, 0);
    } else {
      fn();
    }
  }

  public handleMessage(msg: MainToWorkerMessage): void {
    if (this.disposed) return;
    try {
      switch (msg.type) {
        case 'PING':
          this.post({ type: 'PONG', requestId: msg.requestId, timestamp: Date.now() });
          break;

        case 'INIT':
          this.initSimulation(msg.config);
          break;

        case 'STEP': {
          this.stopLoop();
          const res = this.sim.stepMany(Math.max(1, msg.count), 12);
          const snap = this.sim.getSnapshot();
          for (const gen of res.completedGenerations) {
            this.post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
          }
          this.post({
            type: 'SNAPSHOT',
            snapshot: snap,
            visualEvents: res.visualEvents,
            isPlaying: false,
            activeLoopId: this.activeLoopId,
          });
          break;
        }

        case 'RUN_GENERATION': {
          this.stopLoop();
          this.runMaybeDeferred(() => {
            const completed = this.sim.runCurrentGeneration();
            const snap = this.sim.getSnapshot();
            if (completed) {
              this.post({ type: 'GENERATION_COMPLETED', metrics: completed, snapshot: snap });
            }
            this.post({
              type: 'SNAPSHOT',
              snapshot: snap,
              visualEvents: snap.recentInteractions.slice(-2),
              isPlaying: false,
              activeLoopId: this.activeLoopId,
            });
          });
          break;
        }

        case 'RUN_TO_COMPLETION': {
          this.stopLoop();
          this.runMaybeDeferred(() => {
            const all = this.sim.runToCompletion();
            const snap = this.sim.getSnapshot();
            for (const gen of all) {
              this.post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
            }
            this.post({
              type: 'SNAPSHOT',
              snapshot: snap,
              visualEvents: snap.recentInteractions.slice(-2),
              isPlaying: false,
              activeLoopId: this.activeLoopId,
            });
          });
          break;
        }

        case 'PLAY': {
          this.stopLoop();
          this.speed = msg.speed;
          if (!this.sim.getIsComplete()) {
            this.isPlaying = true;
            const myLoop = this.activeLoopId;
            const { stepsPerBatch, maxVisualEvents } = this.getScheduleParams(this.speed);
            const firstCount = this.speed === 'slow' || this.speed === 'normal' ? 1 : stepsPerBatch;
            const res = this.sim.stepMany(firstCount, maxVisualEvents);
            const snap = this.sim.getSnapshot();
            for (const gen of res.completedGenerations) {
              this.post({ type: 'GENERATION_COMPLETED', metrics: gen, snapshot: snap });
            }
            if (res.isComplete) {
              this.stopLoop();
            }
            this.post({
              type: 'SNAPSHOT',
              snapshot: snap,
              visualEvents: res.visualEvents,
              isPlaying: this.isPlaying,
              activeLoopId: this.activeLoopId,
            });
            if (this.isPlaying && myLoop === this.activeLoopId) {
              this.scheduleTick(myLoop);
            }
          } else {
            this.post({
              type: 'SNAPSHOT',
              snapshot: this.sim.getSnapshot(),
              visualEvents: [],
              isPlaying: false,
              activeLoopId: this.activeLoopId,
            });
          }
          break;
        }

        case 'PAUSE':
          this.stopLoop();
          this.post({
            type: 'SNAPSHOT',
            snapshot: this.sim.getSnapshot(),
            visualEvents: [],
            isPlaying: false,
            activeLoopId: this.activeLoopId,
          });
          break;

        case 'SET_SPEED':
          this.speed = msg.speed;
          if (this.isPlaying) {
            const wasPlaying = this.isPlaying;
            this.stopLoop();
            if (wasPlaying && !this.sim.getIsComplete()) {
              this.isPlaying = true;
              this.scheduleTick(this.activeLoopId);
            }
          }
          break;

        case 'INTERVENE_DELETE_ARCHIVE':
          this.sim.interveneDeleteArchive(msg.fraction);
          this.post({
            type: 'SNAPSHOT',
            snapshot: this.sim.getSnapshot(),
            visualEvents: [],
            isPlaying: this.isPlaying,
            activeLoopId: this.activeLoopId,
          });
          break;

        case 'INTERVENE_SCRAMBLE_ARCHIVE':
          this.sim.interveneScrambleArchive();
          this.post({
            type: 'SNAPSHOT',
            snapshot: this.sim.getSnapshot(),
            visualEvents: [],
            isPlaying: this.isPlaying,
            activeLoopId: this.activeLoopId,
          });
          break;

        case 'INTERVENE_FORCE_TURNOVER': {
          const completed = this.sim.interveneForceTurnover();
          const snap = this.sim.getSnapshot();
          if (completed) {
            this.post({ type: 'GENERATION_COMPLETED', metrics: completed, snapshot: snap });
          }
          this.post({
            type: 'SNAPSHOT',
            snapshot: snap,
            visualEvents: [],
            isPlaying: this.isPlaying,
            activeLoopId: this.activeLoopId,
          });
          break;
        }

        case 'RUN_SUITE': {
          const suiteConfig = structuredClone(msg.suiteConfig);
          this.stopLoop();
          this.runMaybeDeferred(() => {
            const result = runLockedExperimentSuite(
              suiteConfig,
              (completedTrials, totalTrials, label) => {
                this.post({
                  type: 'SUITE_PROGRESS',
                  completedTrials,
                  totalTrials,
                  label,
                });
              },
            );
            this.lastSuiteResult = result;
            this.post({ type: 'SUITE_COMPLETE', result });
          });
          break;
        }

        case 'VERIFY_REPLAY': {
          this.runMaybeDeferred(() => {
            const check = verifyDeterministicReplay(msg.config);
            this.post({
              type: 'REPLAY_VERIFIED',
              identical: check.identical,
              mismatchReason: check.mismatchReason,
              generationsChecked: check.generationsChecked,
            });
          });
          break;
        }

        case 'RUN_SELF_TESTS': {
          this.runMaybeDeferred(() => {
            const results = runAllSelfTests((completed, total, result) => {
              this.post({
                type: 'SELF_TEST_PROGRESS',
                completed,
                total,
                result,
              });
            });
            this.post({ type: 'SELF_TESTS_COMPLETE', results });
          });
          break;
        }

        case 'REQUEST_EXPORT': {
          if (msg.format === 'contrasts_csv') {
            if (!this.lastSuiteResult) {
              this.post({
                type: 'ERROR',
                message: 'No completed multi-trial suite results available for contrasts CSV export.',
                recoverable: true,
              });
              break;
            }
            const stamp = `palimpsest_contrasts_s${this.lastSuiteResult.suiteConfig.baseSeed}`;
            this.post({
              type: 'EXPORT_READY',
              format: 'contrasts_csv',
              filename: `${stamp}.csv`,
              content: exportContrastsToCSV(this.lastSuiteResult),
            });
            break;
          }
          // The live run owns these downloads. Suite exports use their saved entry.
          const bundle = this.sim.buildExportBundle();
          const stamp = `palimpsest_${bundle.mode}_s${bundle.seed}_${bundle.config.condition}`;
          if (msg.format === 'json') {
            this.post({
              type: 'EXPORT_READY',
              format: 'json',
              filename: `${stamp}.json`,
              content: JSON.stringify(bundle, null, 2),
              bundle,
            });
          } else {
            this.post({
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
          this.stopLoop();
          this.post({
            type: 'ERROR',
            message: msg.reason || 'Simulated runtime error for recovery verification.',
            recoverable: true,
          });
          break;
        }
      }
    } catch (err) {
      this.stopLoop();
      this.post({
        type: 'ERROR',
        message: err instanceof Error ? err.message : String(err),
        recoverable: true,
      });
    }
  }
}
