import { inspect, mode, probe } from '../engine/transmission/dictionary.ts';
import { range, scores } from '../engine/transmission/policy.ts';
import type { SimulationSnapshot } from '../engine/types.ts';
import { html, setSafeHtml } from './safeHtml.ts';
export function renderDictionary(
  host: HTMLElement,
  s: SimulationSnapshot,
  download: (name: string, body: string, mime: string) => void,
  open: () => void,
) {
  const pages = s.dictionary ?? [];
  if (!pages.length) {
    host.textContent = s.isComplete
      ? 'Historical Dictionary · Saved summaries have no frozen pages. Replay the original settings.'
      : 'Historical Dictionary · Complete a generation to inspect its frozen code.';
    return;
  }
  setSafeHtml(
    host,
    html`<h3>Historical Dictionary</h3>
      <p>
        Frozen modal choice · ? indicates a tie. Select a cell to trace the association. Recurrence can
        also mean reinvention.
      </p>
      <div class="dict-fields">
        <label
          >Columns
          <select class="ui-input">
            <option>Symbols</option>
            <option>Targets</option>
          </select></label
        >
        <label
          >Target
          <select class="ui-input" id="dict-target">
            ${range(s.config.numStates).map((j) => html`<option>${j}</option>`)}
          </select></label
        >
        <label
          >Symbol
          <select class="ui-input" id="dict-symbol">
            ${range(s.config.numSymbols).map((j) => html`<option>${j}</option>`)}
          </select></label
        >
        <label
          >Probability threshold
          <input class="ui-input" type="number" min="0" max="1" step=".05" value=".6"
        /></label>
        <label
          >Minimum examples <input class="ui-input" type="number" min="1" max="10000" value="3"
        /></label>
      </div>
      <div class="trans-scroll" tabindex="0"></div>
      <div aria-live="polite"></div>
      <button class="btn-secondary">Export dictionary</button>
      <button class="btn-secondary">Test archive edits in Culture Lab</button>`,
  );
  const select = host.querySelector('select')!,
    [threshold, min] = host.querySelectorAll('input');
  const [save, lab] = host.querySelectorAll('button');
  let t = 0,
    m = 0,
    g = 0;
  const state = host.querySelector<HTMLSelectElement>('#dict-target')!,
    message = host.querySelector<HTMLSelectElement>('#dict-symbol')!;
  state.onchange = message.onchange = () => {
    t = +state.value;
    m = +message.value;
    show();
  };
  const settings = () => ({ threshold: threshold!.valueAsNumber, min: min!.valueAsNumber });
  const cross = pages.map((p, i) => scores(p, pages[0], pages[i - 1]));
  save!.onclick = () => {
    if (valid())
      download(
        'dictionary.json',
        JSON.stringify({
          schema: 'dictionary-1',
          engine: s.softwareVersion,
          interventions: s.interventions,
          config: s.config,
          settings: settings(),
          selected: { g, t, m },
          probe: probe(pages, s.config, g, t, m),
          pages,
          cross,
        }),
        'application/json',
      );
  };
  lab!.onclick = open;
  function valid() {
    return (
      threshold!.reportValidity() &&
      min!.reportValidity() &&
      Number.isFinite(settings().threshold) &&
      Number.isFinite(settings().min)
    );
  }
  function show() {
    if (!valid()) return;
    state.value = String(t);
    message.value = String(m);
    const rows = inspect(pages, t, m, settings().threshold, settings().min);
    const sample = pages[g]!;
    const comparison = probe(pages, s.config, g, t, m);
    const supported = rows.filter((x) => x.observed);
    setSafeHtml(
      host.querySelector('[aria-live]')!,
      html`<h4>Target ${t} ↔ symbol ${m} · G${g}</h4>
        <p>
          First / last live observation · ${supported[0]?.g ?? '—'} / ${supported.at(-1)?.g ?? '—'}. All
          live counts, incoming archive before practice. — unavailable.
        </p>
        <div class="trans-scroll" tabindex="0">
          <table>
            <caption>
              Frozen policy vs training evidence
            </caption>
            <thead>
              <tr>
                ${['G', 'Status', 'P(symbol | target)', 'P(guess | symbol)', 'Observed', 'Archive', 'Fidelity'].map((k) => html`<th>${k}</th>`)}
              </tr>
            </thead>
            <tbody>
              ${rows.map(
                (x) =>
                  html`<tr>
                    <th>${x.g === g ? 'Selected ' : ''}${x.g}</th>
                    <td>${x.status}</td>
                    <td>${x.production!.toFixed(3)}</td>
                    <td>${x.interpretation!.toFixed(3)}</td>
                    <td>${x.observed}/${x.ofTarget}</td>
                    <td>${x.incomingRecords}</td>
                    <td>${x.fidelity!.toFixed(3)}</td>
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>
        <h4>Remove target ${t} → symbol ${m} from G${g}</h4>
        <p>
          Hypothetical fresh tabular learners, one pass over the last ${sample.outgoing?.length} of
          ${sample.available} outgoing records. No live feedback. Random deletion keeps the same count.
          The original run stays intact.
        </p>
        <div class="trans-scroll" tabindex="0">
          <table>
            <caption>
              Selected association and cross-play against G${g}
            </caption>
            <thead>
              <tr>
                ${['Evidence', 'Updates per role', 'Production', 'Interpretation', 'G' + g + ' → new', 'New → G' + g].map((x) => html`<th>${x}</th>`)}
              </tr>
            </thead>
            <tbody>
              ${comparison.map(
                (x) =>
                  html`<tr>
                    <th>${x.label}</th>
                    <td>${x.updates}</td>
                    ${[x.production, x.interpretation, x.parentIn, x.parentOut].map((y) => html`<td>${y?.toFixed(3)}</td>`)}
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>
        <details>
          <summary>Exact cross-play, sensitivity and drift</summary>
          <pre>
${JSON.stringify({ generation: g, selected: rows[g], founder: rows[0], parent: rows[g - 1] ?? null, cross: cross[g] }, null, 2)}</pre>
        </details>`,
    );
  }
  function draw() {
    const target = select.selectedIndex === 1,
      cols = range(target ? s.config.numStates : s.config.numSymbols);
    const box = host.querySelector('.trans-scroll')!;
    setSafeHtml(
      box,
      html`<table>
        <caption>
          ${target ? 'Target → symbol' : 'Symbol → guess'}
        </caption>
        <thead>
          <tr>
            <th>Generation</th>
            ${cols.map((j) => html`<th>${j}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${pages.map(
            (p, i) =>
              html`<tr>
                <th>G${i}</th>
                ${cols.map((j) => html`<td><button type="button" class="btn-secondary" aria-label="Generation ${i}, ${target ? 'target' : 'symbol'} ${j}, mode ${mode((target ? p.send : p.read)[j]!) ?? 'tied'}">${mode((target ? p.send : p.read)[j]!) ?? '?'}</button></td>`)}
              </tr>`,
          )}
        </tbody>
      </table>`,
    );
    box.querySelectorAll('button').forEach(
      (b, i) =>
        (b.onclick = () => {
          g = Math.floor(i / cols.length);
          const j = i % cols.length,
            p = pages[g]!;
          if (target) {
            t = j;
            m = mode(p.send[j]!) ?? m;
          } else {
            m = j;
            t = mode(p.read[j]!) ?? t;
          }
          show();
        }),
    );
    show();
  }
  threshold!.required = min!.required = true;
  select.onchange = draw;
  threshold!.onchange = min!.onchange = show;
  draw();
}
