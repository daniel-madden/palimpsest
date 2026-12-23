import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/engine/types.ts';
import type { MainToWorkerMessage, WorkerToMainMessage } from '../../src/worker/protocol.ts';
import { SimulationTransport } from '../../src/worker/simTransport.ts';

// Stub Vite's `?worker&inline` virtual import so Vitest can load simTransport in Node.
vi.mock('../../src/worker/simWorker.ts?worker&inline', () => ({
  default: class DummyInlineWorker {
    constructor() {
      throw new Error('Default inline worker should not be invoked directly in stubbed tests');
    }
  },
}));

class StubWorker {
  public onmessage: ((ev: MessageEvent<WorkerToMainMessage>) => void) | null = null;
  public onerror: ((ev: ErrorEvent) => void) | null = null;
  public onmessageerror: (() => void) | null = null;
  public posted: MainToWorkerMessage[] = [];
  public terminated = false;

  public postMessage(msg: MainToWorkerMessage): void {
    this.posted.push(msg);
  }

  public terminate(): void {
    this.terminated = true;
  }

  public emit(msg: WorkerToMainMessage): void {
    this.onmessage?.({ data: msg } as MessageEvent<WorkerToMainMessage>);
  }

  public fail(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }
}

const flushAsync = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Phase 5 — SimulationTransport worker-failure fallback to SimRuntime', () => {
  const originalWorker = (globalThis as Record<string, unknown>).Worker;

  afterEach(() => {
    if (originalWorker === undefined) {
      delete (globalThis as Record<string, unknown>).Worker;
    } else {
      (globalThis as Record<string, unknown>).Worker = originalWorker;
    }
  });

  it('falls back immediately when global Worker API is unavailable and executes queued INIT + STEP', async () => {
    delete (globalThis as Record<string, unknown>).Worker;
    const received: WorkerToMainMessage[] = [];
    const transport = new SimulationTransport({ readyTimeoutMs: 50 });
    transport.onmessage = (ev) => received.push(ev.data);

    transport.postMessage({
      type: 'INIT',
      config: { ...DEFAULT_CONFIG, generations: 1, trainingStepsPerGen: 20, evaluationStepsPerGen: 20 },
    });
    transport.postMessage({ type: 'STEP', count: 3 });

    await flushAsync(40);
    const info = transport.getInfo();
    expect(info.mode).toBe('main_thread_fallback');
    expect(info.ready).toBe(true);
    expect(info.fallbackReason).toContain('unavailable');
    expect(received.some((m) => m.type === 'WORKER_READY')).toBe(true);
    const snaps = received.filter((m) => m.type === 'SNAPSHOT');
    expect(snaps.length).toBeGreaterThanOrEqual(2);
    expect(snaps[snaps.length - 1]!.snapshot.globalStep).toBe(3);

    transport.terminate();
  });

  it('falls back to SimRuntime when Worker construction throws synchronously', async () => {
    (globalThis as Record<string, unknown>).Worker = StubWorker;
    const received: WorkerToMainMessage[] = [];
    const transport = new SimulationTransport({
      readyTimeoutMs: 50,
      workerFactory: () => {
        throw new Error('CSP blocked worker construction');
      },
    });
    transport.onmessage = (ev) => received.push(ev.data);
    transport.postMessage({ type: 'PING', requestId: 42 });

    await flushAsync(40);
    expect(transport.getInfo().mode).toBe('main_thread_fallback');
    expect(transport.getInfo().fallbackReason).toContain('CSP blocked');
    expect(received.some((m) => m.type === 'PONG' && m.requestId === 42)).toBe(true);

    transport.terminate();
  });

  it('falls back to SimRuntime when stubbed Worker emits onerror before WORKER_READY', async () => {
    (globalThis as Record<string, unknown>).Worker = StubWorker;
    let stub!: StubWorker;
    const received: WorkerToMainMessage[] = [];
    const transport = new SimulationTransport({
      readyTimeoutMs: 200,
      workerFactory: () => {
        stub = new StubWorker();
        return stub as unknown as Worker;
      },
    });
    transport.onmessage = (ev) => received.push(ev.data);
    transport.postMessage({
      type: 'INIT',
      config: { ...DEFAULT_CONFIG, generations: 1, trainingStepsPerGen: 20, evaluationStepsPerGen: 20 },
    });
    transport.postMessage({ type: 'STEP', count: 2 });

    // Worker fails during startup before emitting WORKER_READY
    stub.fail('Failed to fetch worker script');

    await flushAsync(40);
    expect(stub.terminated).toBe(true);
    expect(transport.getInfo().mode).toBe('main_thread_fallback');
    expect(transport.getInfo().fallbackReason).toContain('Failed to fetch worker script');
    const lastSnap = received.filter((m) => m.type === 'SNAPSHOT').pop();
    expect(lastSnap?.snapshot.globalStep).toBe(2);

    transport.terminate();
  });

  it('falls back to SimRuntime if stubbed Worker hangs past readyTimeoutMs', async () => {
    (globalThis as Record<string, unknown>).Worker = StubWorker;
    let stub!: StubWorker;
    const received: WorkerToMainMessage[] = [];
    const transport = new SimulationTransport({
      readyTimeoutMs: 30,
      workerFactory: () => {
        stub = new StubWorker();
        return stub as unknown as Worker;
      },
    });
    transport.onmessage = (ev) => received.push(ev.data);
    transport.postMessage({ type: 'PING', requestId: 99 });

    await flushAsync(80);
    expect(stub.terminated).toBe(true);
    expect(transport.getInfo().mode).toBe('main_thread_fallback');
    expect(transport.getInfo().fallbackReason).toContain('did not emit WORKER_READY');
    expect(received.some((m) => m.type === 'PONG' && m.requestId === 99)).toBe(true);

    transport.terminate();
  });

  it('stays in dedicated_worker mode when stubbed Worker emits WORKER_READY and flushes queued messages', () => {
    (globalThis as Record<string, unknown>).Worker = StubWorker;
    let stub!: StubWorker;
    const received: WorkerToMainMessage[] = [];
    const errors: string[] = [];
    let msgErrCount = 0;

    const transport = new SimulationTransport({
      readyTimeoutMs: 200,
      workerFactory: () => {
        stub = new StubWorker();
        return stub as unknown as Worker;
      },
    });
    transport.onmessage = (ev) => received.push(ev.data);
    transport.onerror = (err) => errors.push(err.message);
    transport.onmessageerror = () => {
      msgErrCount += 1;
    };

    transport.postMessage({ type: 'PING', requestId: 7 });
    expect(stub.posted).toHaveLength(0); // buffered until WORKER_READY

    stub.emit({ type: 'WORKER_READY', version: '0.2.0', timestamp: 1 });
    expect(transport.getInfo().mode).toBe('dedicated_worker');
    expect(transport.getInfo().ready).toBe(true);
    expect(stub.posted).toEqual([{ type: 'PING', requestId: 7 }]);

    // Post-ready errors are forwarded rather than silently triggering fallback
    stub.fail('Runtime worker error');
    stub.onmessageerror?.();
    expect(transport.getInfo().mode).toBe('dedicated_worker');
    expect(errors).toEqual(['Runtime worker error']);
    expect(msgErrCount).toBe(1);

    transport.ensureHealthy();
    transport.terminate();
    expect(stub.terminated).toBe(true);
  });
});
