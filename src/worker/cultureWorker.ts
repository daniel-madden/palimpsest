import { run, type Report } from '../engine/transmission/index.ts';
import type { Design as Transmission } from '../engine/transmission/core.ts';
import { runStudy, type Design } from '../engine/culture.ts';
import { intervene, type Settings } from '../engine/interventions.ts';

export type CultureReply =
  | { kind: 'transmission'; result: Report }
  | { kind: 'study'; result: ReturnType<typeof runStudy> }
  | { kind: 'intervention'; result: ReturnType<typeof intervene> }
  | { kind: 'error'; message: string };

self.onmessage = ({ data }: MessageEvent<Design | Settings | Transmission>) => {
  try {
    const reply: CultureReply =
      'practice' in data
        ? { kind: 'transmission', result: run(data) }
        : 'budget' in data
          ? { kind: 'study', result: runStudy(data) }
          : { kind: 'intervention', result: intervene(data) };
    self.postMessage(reply);
  } catch (error) {
    self.postMessage({ kind: 'error', message: String(error) } satisfies CultureReply);
  }
};

self.postMessage({ kind: 'ready' });
