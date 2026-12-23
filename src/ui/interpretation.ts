import type { SignalVisualEvent } from '../engine/types.ts';

export function accuracy(value: number | null, chance: number, n: number) {
  if (value === null || !Number.isFinite(value) || !Number.isFinite(chance) || !(n > 0))
    return 'No observations yet';
  const points = (value - chance) * 100;
  if (Math.abs(points) < 1e-10) return 'At chance';
  const size = Math.abs(points);
  return `${size < 0.05 ? '<0.1' : size.toFixed(1)} percentage points ${points > 0 ? 'above' : 'below'} chance`;
}

export function interaction(e: SignalVisualEvent) {
  if (e.phase === 'archive_exposure')
    return `Record ${e.globalStep}: ${e.senderId} reviewed target S${e.targetState} and symbol ${e.symbol}. ${e.receiverId} reviewed symbol ${e.deliveredSymbol} and guess S${e.receiverGuess}. Recorded reward ${e.reward}.`;
  const source = 'Round';
  return `${source} ${e.globalStep}: ${e.senderId} saw target S${e.targetState} and sent symbol ${e.symbol}. ${e.receiverId} received ${e.deliveredSymbol} and guessed S${e.receiverGuess}. ${e.success ? 'Correct' : 'Incorrect'} · reward ${e.reward}.`;
}

export function preference(row: number[], labels: string[]) {
  if (!row.length || !row.every(Number.isFinite)) return 'Unavailable';
  const best = Math.max(...row);
  const leaders = labels.filter((_, i) => row[i] === best);
  const others = row.filter(v => v < best);
  return `${leaders.length > 1 ? 'Tie: ' : ''}${leaders.join(', ')} (${best.toFixed(3)})` +
    (others.length ? ` · next ${Math.max(...others).toFixed(3)}` : ' · no preference');
}
