import { matchedSubset } from './subset.ts';
import { createFreshPopulation, type Population } from '../agents.ts';
import { SeededPRNG as RNG } from '../prng.ts';
import type { SimulationConfig, ArchiveRecord } from '../types.ts';
import { scores, range, greedy, pool, type Matrix, type Code, fidelity, sum } from './policy.ts';
export interface Page extends Code {
  outgoing?: string[];
  available?: number;
  counts: Matrix;
  archive: Matrix;
}
export function blank(n: number, m: number) {
  return range(n).map(() => range(m).fill(0));
}
export function page(
  p: Population,
  counts: Matrix,
  records: readonly ArchiveRecord[],
  outgoing: readonly ArchiveRecord[] = [],
): Page {
  const n = counts.length,
    m = counts[0]!.length;
  const rows = (q: number[], w: number) =>
    range(q.length / w).map((i) => greedy(q.slice(i * w, (i + 1) * w)));
  const archive = blank(n, m);
  for (const r of records) archive[r.state]![r.symbol]!++;
  return {
    counts,
    available: outgoing.length,
    outgoing: outgoing.slice(-80).map((e) => [e.state, e.symbol, e.receiverAction, e.reward].join(',')),
    archive,
    send: pool(p.senders.map((a) => rows(a.snapshot().qTable, m))),
    read: pool(p.receivers.map((a) => rows(a.snapshot().qTable, n))),
  };
}
export function mode(v: number[]) {
  const max = Math.max(...v),
    indices = range(v.length).filter((i) => Math.abs(max - v[i]!) < 1e-12);
  return indices.length === 1 ? indices[0]! : null;
}
export function inspect(pages: Page[], t: number, m: number, threshold: number, min: number) {
  const qualifies = (p: Page, k: number, h: number) =>
    mode(p.send[t]!) === m &&
    mode(p.read[m]!) === t &&
    Math.min(p.send[t]![m]!, p.read[m]![t]!) >= h &&
    p.counts[t]![m]! >= k;
  let past = false,
    last = false;
  return pages.map((p, g) => {
    const n = p.counts[t]![m]!,
      den = sum(p.counts[t]!),
      column = sum(p.counts.map((row) => row[m]!));
    const ok = qualifies(p, min, threshold);
    const status = ok
      ? last
        ? 'persistent'
        : past
          ? 'recurrent'
          : 'established'
      : last
        ? 'lost'
        : n < min
          ? 'insufficient'
          : 'unresolved';
    past ||= ok;
    last = ok;
    return {
      g,
      status,
      production: p.send[t]![m],
      interpretation: p.read[m]![t],
      observed: n,
      ofTarget: den,
      frequency: den ? n / den : null,
      inferredTarget: column ? n / column : null,
      incomingRecords: p.archive[t]![m],
      ambiguous: mode(p.read[m]!) === null,
      synonyms: range(p.read.length).filter((j) => mode(p.read[j]!) === t && p.send[t]![j]! > 0),
      fidelity: fidelity(p.send, p.read)[t],
      drift: g ? sum(p.send[t]!.map((x, i) => Math.abs(x - pages[g - 1]!.send[t]![i]!))) / 2 : null,
      stricter: qualifies(p, min + 1, Math.min(1, threshold + 0.1)),
    };
  });
}

// A short, paired one-pass probe of the selected generation, independent of actual turnover.
export function probe(pages: Page[], config: SimulationConfig, g: number, t: number, m: number) {
  const source = pages[g]!;
  const all = (source.outgoing ?? []).map((row) => row.split(',').map(Number));
  const retained = all.filter((row) => row[0] !== t || row[1] !== m);
  const random = matchedSubset(
    all,
    RNG.fromDerived(config.seed, 'dictionary deletion', g),
  )(retained.length);
  const conditions = { intact: all, removed: retained, random, empty: [] };
  return Object.entries(conditions).map(([label, rows]) => {
    const p = createFreshPopulation({ ...config, generation: g + 1, architecture: 'tabular_q' });
    RNG.fromDerived(config.seed, 'dictionary exposure', g)
      .shuffle(rows)
      .forEach(([state, symbol, guess, reward], i) => {
        p.senders[i % p.senders.length]!.observeArchiveRecord(
          state!,
          symbol!,
          reward!,
          config.archiveLearningRate,
        );
        p.receivers[i % p.receivers.length]!.observeArchiveRecord(
          symbol!,
          guess!,
          reward!,
          config.archiveLearningRate,
        );
      });
    const { send, read } = page(p, blank(config.numStates, config.numSymbols), []);
    return {
      label,
      updates: rows.length,
      send,
      read,
      production: send[t]![m],
      interpretation: read[m]![t],
      ...scores({ send, read }, pages[0], source),
    };
  });
}
