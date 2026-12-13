/**
 * PALIMPSEST — Dedicated Simulation Web Worker Entry Point
 *
 * Thin Web Worker wrapper over SimRuntime so simulation logic runs completely
 * off the UI thread and independently of graphical refresh rates.
 */

import type { MainToWorkerMessage } from './protocol.ts';
import { SimRuntime } from './simRuntime.ts';

const runtime = new SimRuntime((msg) => {
  self.postMessage(msg);
});

runtime.emitReady();

self.onmessage = (event: MessageEvent<MainToWorkerMessage>) => {
  runtime.handleMessage(event.data);
};
