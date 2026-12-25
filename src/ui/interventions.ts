import type { intervene } from '../engine/interventions.ts';
import { html, setSafeHtml } from './safeHtml.ts';
export const interventionProtocols = {
  channel: [
    'The Third Channel',
    'Does the pair rely on the extra mark?',
    'A sender chooses a symbol and one binary mark together. Replace each part independently with uniform noise during frozen tests. Try two symbols, then four.',
  ],
  ritual: [
    'The Ritual',
    'Can a shared cue matter without revealing the target?',
    'A fair coin selects one of two memory tables for both partners before each exchange. Keep, reverse or disconnect the cues during testing. The cue is supplied, not invented by the pair.',
  ],
  resume: [
    'Return to Work',
    'Does an interruption disrupt an unfinished convention?',
    'Compare rest, extra practice and a competing task that rewards the next target in cyclic order. Separate memory isolates that task. Everyone returns for 40 more rounds.',
  ],
} as const;
const pct = (x: number) => (100 * x).toFixed(2) + '%';
const pp = (x: number) => (100 * x).toFixed(2) + ' pp';
export function renderIntervention(
  root: HTMLElement,
  result: ReturnType<typeof intervene>,
  download: (name: string, body: string, mime: string) => void,
) {
  const { trials, design, summary } = result;
  const resume = design.study === 'resume';
  const base = trials.reduce((s, t) => s + t.baseline, 0) / trials.length;
  setSafeHtml(
    root,
    html` <div class="cl-row">
        <h3>Frozen accuracy · ${pct(base)} before intervention</h3>
        <button class="btn-secondary" id="cl-export">Export evidence · JSON</button>
      </div>
      <p>
        Seed ${design.seed} · ${design.trials} paired trials · ${design.rounds} training rounds · 25%
        chance
      </p>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Intervention</th>
              <th>${resume ? 'On return' : 'Accuracy'}</th>
              <th>Change</th>
              <th>Paired SD</th>
              ${design.study === 'channel' ? html`<th>Best decoder</th>` : ''}
              ${resume ? html`<th>After 40</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${summary.map(
              (row) =>
                html`<tr>
                  <td>${row.label}</td>
                  <td><strong>${pct(row.score)}</strong></td>
                  <td>${pp(row.delta)}</td>
                  <td>${row.sd === null ? '—' : pp(row.sd)}</td>
                  ${row.optimal === null ? '' : html`<td>${pct(row.optimal)}</td>`}
                  ${row.after === null ? '' : html`<td>${pct(row.after)}</td>`}
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <p>
        Change subtracts each trial’s original accuracy. SD shows the spread of these differences in
        percentage points and needs two trials.
      </p>
      <p>
        ${design.study === 'channel'
          ? 'Best decoder is the maximum accuracy possible given the surviving signal and knowledge of the sender. The gap shows how much the trained receiver leaves unused. With both signals randomized, both scores must be 25%.'
          : resume
            ? 'Rest and separate memory should agree exactly. Compare the competing task against rest to isolate interference at equal primary practice.'
            : 'Reversing both cues keeps them synchronized. Opposite cues pair each sender table with the other receiver table.'}
      </p>
      <label
        >Inspect trial<select class="ui-input" id="cl-trial">
          ${trials.map((t, i) => html`<option value="${i}">${i + 1} · seed ${t.seed}</option>`)}
        </select></label
      >
      <div id="cl-detail"></div>
      <p>
        Export before switching studies. Recompute the file with python3 tests/audit_interventions.py
        FILE.json or replay it with node tests/engine/replay-culture.mjs FILE.json.
      </p>`,
  );
  root.querySelector('button')!.onclick = () =>
    download(
      'culture-' + design.study + '-' + design.seed + '.json',
      JSON.stringify(result),
      'application/json',
    );
  const select = root.querySelector('select')!;
  function inspect() {
    const t = trials[Number(select.value)]!;
    setSafeHtml(
      root.querySelector('#cl-detail')!,
      html`<p>Baseline ${pct(t.baseline)}</p>
        <table class="data-table">
          <tbody>
            ${t.branches.map(
              (b) =>
                html`<tr>
                  <td>${b.label}</td>
                  <td>${pct(b.score)}</td>
                  ${b.after !== undefined ? html`<td>After 40 · ${pct(b.after)}</td>` : ''}
                </tr>`,
            )}
          </tbody>
        </table>`,
    );
  }
  select.onchange = inspect;
  inspect();
}
