/**
 * PALIMPSEST — Resilient Simulation Transport (Inline Web Worker + Auto-Fallback)
 *
 * Uses Vite's inline bundled Web Worker (?worker&inline) so worker startup
 * requires zero extra HTTP requests (immune to authenticated proxy redirects,
 * subpath rewrites, missing cookies, and CORS failures).
 *
 * Buffers all messages until WORKER_READY arrives so early INIT/PLAY calls are
 * never dropped. If the host environment explicitly blocks Web Workers (e.g.,
 * strict CSP worker-src 'none' or opaque sandboxed iframe) or the worker fails
 * to complete its readiness handshake within 1,200 ms, automatically fails over
 * to an asynchronous in-process SimRuntime running the identical deterministic
 * engine and protocol.
 */

import InlineSimWorker from './simWorker.ts?worker&inline';
import type { MainToWorkerMessage, WorkerToMainMessage } from './protocol.ts';
import { SimRuntime } from './simRuntime.ts';

export type TransportMode = 'dedicated_worker' | 'main_thread_fallback';

export interface TransportInfo {
  readonly mode: TransportMode;
  readonly ready: boolean;
  readonly fallbackReason: string | null;
}

export class SimulationTransport {
  private worker: Worker | null = null;
  private fallbackRuntime: SimRuntime | null = null;
  private mode: TransportMode = 'dedicated_worker';
  private fallbackReason: string | null = null;
  private ready = false;
  private terminated = false;
  private pendingQueue: MainToWorkerMessage[] = [];
  private readyTimeout: ReturnType<typeof setTimeout> | null = null;
  private readonly readyTimeoutMs: number;
  private readonly workerFactory: () => Worker;

  public onmessage: ((event: MessageEvent<WorkerToMainMessage>) => void) | null = null;
  public onerror: ((err: { message: string }) => void) | null = null;
  public onmessageerror: (() => void) | null = null;

  constructor(options: { readyTimeoutMs?: number; workerFactory?: () => Worker } = {}) {
    this.readyTimeoutMs = options.readyTimeoutMs ?? 1200;
    this.workerFactory = options.workerFactory ?? (() => new InlineSimWorker());
    this.startWorker();
  }

  public getInfo(): TransportInfo {
    return {
      mode: this.mode,
      ready: this.ready,
      fallbackReason: this.fallbackReason,
    };
  }

  public postMessage(msg: MainToWorkerMessage): void {
    if (this.terminated) return;
    if (!this.ready) {
      this.pendingQueue.push(msg);
      return;
    }
    this.deliverToBackend(msg);
  }

  public ensureHealthy(): void {
    if (this.terminated) return;
    if (!this.worker && !this.fallbackRuntime) {
      this.startWorker();
    }
  }

  public terminate(): void {
    this.terminated = true;
    this.clearReadyTimeout();
    this.pendingQueue = [];
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.fallbackRuntime) {
      this.fallbackRuntime.dispose();
      this.fallbackRuntime = null;
    }
  }

  private clearReadyTimeout(): void {
    if (this.readyTimeout !== null) {
      clearTimeout(this.readyTimeout);
      this.readyTimeout = null;
    }
  }

  private emitMessage(msg: WorkerToMainMessage): void {
    if (this.terminated) return;
    this.onmessage?.({ data: msg } as MessageEvent<WorkerToMainMessage>);
  }

  private deliverToBackend(msg: MainToWorkerMessage): void {
    if (this.fallbackRuntime) {
      this.fallbackRuntime.handleMessage(msg);
    } else if (this.worker) {
      this.worker.postMessage(msg);
    }
  }

  private flushQueue(): void {
    if (this.terminated || !this.ready) return;
    const queued = this.pendingQueue.splice(0, this.pendingQueue.length);
    for (const msg of queued) {
      this.deliverToBackend(msg);
    }
  }

  private startWorker(): void {
    this.clearReadyTimeout();
    this.ready = false;

    if (typeof Worker === 'undefined') {
      this.activateFallback('Web Worker API is unavailable in this environment.');
      return;
    }

    try {
      const w = this.workerFactory();
      this.worker = w;
      this.mode = 'dedicated_worker';
      this.fallbackReason = null;

      this.readyTimeout = setTimeout(() => {
        if (!this.ready && !this.terminated && this.worker === w) {
          this.activateFallback(
            `Dedicated Web Worker did not emit WORKER_READY within ${this.readyTimeoutMs} ms.`,
          );
        }
      }, this.readyTimeoutMs);

      w.onmessage = (event: MessageEvent<WorkerToMainMessage>) => {
        if (this.terminated || this.worker !== w) return;
        const msg = event.data;
        if (!this.ready && msg?.type === 'WORKER_READY') {
          this.ready = true;
          this.clearReadyTimeout();
          this.emitMessage(msg);
          this.flushQueue();
          return;
        }
        this.emitMessage(msg);
      };

      w.onerror = (err: ErrorEvent) => {
        if (this.terminated || this.worker !== w) return;
        const message = err?.message || 'Web Worker failed to initialize or execute.';
        if (!this.ready) {
          this.activateFallback(`Dedicated Web Worker blocked or failed on startup: ${message}`);
          return;
        }
        this.onerror?.({ message });
      };

      w.onmessageerror = () => {
        if (this.terminated || this.worker !== w) return;
        if (!this.ready) {
          this.activateFallback('Dedicated Web Worker message deserialization failed on startup.');
          return;
        }
        this.onmessageerror?.();
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      this.activateFallback(`Dedicated Web Worker construction threw: ${reason}`);
    }
  }

  private activateFallback(reason: string): void {
    if (this.terminated || this.fallbackRuntime) return;
    this.clearReadyTimeout();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore terminate errors on failed worker
      }
      this.worker = null;
    }

    this.mode = 'main_thread_fallback';
    this.fallbackReason = reason;
    this.fallbackRuntime = new SimRuntime(
      (msg) => {
        queueMicrotask(() => this.emitMessage(msg));
      },
      { deferHeavyTasks: true },
    );
    this.ready = true;
    this.fallbackRuntime.emitReady();
    // Flush queued messages asynchronously after WORKER_READY microtask
    queueMicrotask(() => this.flushQueue());
  }
}
