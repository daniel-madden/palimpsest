export type Matrix = number[][];
export interface Code {
  send: Matrix;
  read: Matrix;
}
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const uniform = (n: number) => range(n).map(() => 1 / n);
export const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export const mean = (v: number[]) => sum(v) / v.length;
export function distribution(v: number[], n: number) {
  if (
    !n ||
    v.length !== n ||
    v.some((x) => !Number.isFinite(x) || x < 0 || x > 1) ||
    Math.abs(sum(v) - 1) > 1e-9
  )
    throw RangeError('Invalid probability row');
  return v;
}
// Match the engine's running maximum tolerance, including near ties.
export function greedy(row: number[]) {
  let best = -Infinity,
    winners: number[] = [];
  row.forEach((v, i) => {
    if (!Number.isFinite(v)) throw RangeError('Invalid preference');
    if (v > best + 1e-12) {
      best = v;
      winners = [i];
    } else if (Math.abs(v - best) <= 1e-12) winners.push(i);
  });
  return row.map((_, i) => (winners.includes(i) ? 1 / winners.length : 0));
}
export function pool(agents: Matrix[], weights = uniform(agents.length)) {
  distribution(weights, agents.length);
  const rows = agents[0]!.length,
    cols = agents[0]![0]!.length;
  const out = range(rows).map(() => range(cols).fill(0));
  agents.forEach((a, i) => {
    if (a.length !== rows) throw RangeError('Policy shape');
    a.forEach((row, t) =>
      distribution(row, cols).forEach((p, m) => {
        out[t]![m] = out[t]![m]! + weights[i]! * p;
      }),
    );
  });
  return out;
}
export function fidelity(send: Matrix, read: Matrix) {
  read.forEach((row) => distribution(row, send.length));
  return send.map((row, t) => sum(distribution(row, read.length).map((p, m) => p * read[m]![t]!)));
}
export function exact(send: Matrix, read: Matrix, prior = uniform(send.length)) {
  const f = fidelity(send, read);
  return sum(distribution(prior, send.length).map((p, t) => p * f[t]!));
}
export function scores(c: Code, a?: Code, parent?: Code, b?: Code, prior = uniform(c.send.length)) {
  const against = (s?: Code, r?: Code) => (s && r ? exact(s.send, r.read, prior) : null);
  return {
    internal: against(c, c)!,
    parentIn: against(parent, c),
    parentOut: against(c, parent),
    founderIn: against(a, c),
    founderOut: against(c, a),
    otherIn: against(b, c),
    otherOut: against(c, b),
  };
}
