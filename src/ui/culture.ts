import './transmission.css';
import { choices, configure, readDesign, renderTransmission } from './transmission.ts';
import { steps } from '../engine/transmission/index.ts';
import type { Design as Transmission } from '../engine/transmission/core.ts';
import CultureWorker from '../worker/cultureWorker.ts?worker&inline';
import type { CultureReply } from '../worker/cultureWorker.ts';
import {
  interventionSteps,
  initial,
  type Settings,
  type Intervention,
} from '../engine/interventions.ts';
import { interventionProtocols, renderIntervention } from './interventions.ts';
import { studySteps, defaults, type runStudy, type Design, type Study } from '../engine/culture.ts';
import { html, setSafeHtml } from './safeHtml.ts';

const protocols = {
  daughter: [
    'The Daughter',
    'Can a new pair learn the founders’ code from a few exchanges?',
    'Compare records involving sender 0 with pooled records and an independent population. Curated records prioritize one success per target. Copied pair takes the first sender and receiver tables directly.',
  ],
  school: [
    'The School',
    'When is a demonstration worth its cost?',
    'A teacher learns to skip lessons, sample at random or prioritize successful examples across targets. It trains on 72 separate populations. Matched random spends the same budget as the learned choice.',
  ],
  museum: [
    'The Museum',
    'Does the location of a persistent mark carry information?',
    'Each of four sites keeps the last symbol used there. A visitor treats each mark as a successful example. Move the marks, replace them with another population’s marks or restore their locations.',
  ],
  ...interventionProtocols,
} as const;
type Result = ReturnType<typeof runStudy>;
const pct = (x: number) => (100 * x).toFixed(1) + '%';
const points = (x: number) => (100 * x).toFixed(1) + ' pp';

function report(result: Result) {
  const { design: d, summary, instructor, trials } = result;
  return html` <div class="cl-row">
      <h3>Compatibility with founders</h3>
      <button class="btn-secondary" id="cl-export">Export evidence · JSON</button>
    </div>
    <p>
      Seed ${d.seed} · ${trials.length} paired trials · ${d.rounds} founder rounds ·
      ${pct(trials.reduce((a, t) => a + t.founderAccuracy, 0) / trials.length)} within founders
    </p>
    ${
      instructor
        ? html`<p>
              Learned choice <strong>${instructor.choice}</strong>. Net score subtracts ${points(d.cost)}
              per example from initial compatibility. Training means are separate from the test below.
            </p>
            <details>
              <summary>Teacher training</summary>
              ${instructor.actions.map(
                (a, i) =>
                  html`<p>
                    ${a} · ${instructor.counts[i]} episodes · mean net ${pct(instructor.means[i]!)}
                  </p>`,
              )}
            </details>`
        : ''
    }
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Branch</th>
            <th>Examples</th>
            <th>Initial</th>
            <th>After 40</th>
            <th>Within pair</th>
            <th>Next pair</th>
            <th>Initial Δ</th>
            <th>Paired SD</th>
            ${instructor ? html`<th>Net</th>` : ''}
          </tr>
        </thead>
        <tbody>
          ${summary.map(
            (r) =>
              html`<tr>
                <td>${r.label}</td>
                <td>${r.examples.toFixed(1)}</td>
                <td><strong>${pct(r.before)}</strong></td>
                <td>${pct(r.after)}</td>
                <td>${pct(r.internal)}</td>
                <td>${pct(r.descendant)}</td>
                <td>${points(r.difference)}</td>
                <td>${r.sd === null ? '—' : points(r.sd)}</td>
                ${instructor ? html`<td>${pct(r.utility)}</td>` : ''}
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
    <p>
      Initial scores follow exposure. After 40 rounds, successors may agree with each other while losing
      compatibility with founders. Next pair measures compatibility with the original founders after one
      further replacement using only the last eight practice exchanges. Δ compares initial scores with
      ${summary[0]!.label}. SD measures spread across paired differences in percentage points and
      requires two or more trials.
    </p>
    <div class="cl-row">
      <h3>Inspect a checkpoint</h3>
      <label
        >Founding history
        <select id="cl-trial" class="ui-input">
          ${trials.map((t, i) => html`<option value="${i}">${i + 1} · seed ${t.seed}</option>`)}
        </select></label
      >
    </div>
    <div id="cl-detail"></div>
    <details>
      <summary>How to verify a score</summary>
      <p>
        For each target, multiply the probability of sending each symbol by the probability of guessing
        that target given that symbol. Sum over symbols and average over targets and partner pairs.
        Compatibility averages both directions. Greedy choices split ties uniformly. Guessing gives 25%.
      </p>
      <p>
        Export before reloading. The file includes both source histories, example choices, frozen
        policies, practice rounds and scores. Verify it with python3 tests/audit_culture.py FILE.json
        from the repository.
      </p>
    </details>`;
}
function checkpoint(result: Result, index: number) {
  const t = result.trials[index]!;
  return html`<p>
      Founders scored ${pct(t.founderAccuracy)} together. Both directions below are measured before
      practice.
    </p>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Branch</th>
            <th>Founder sends</th>
            <th>Successor sends</th>
            <th>After 40</th>
            ${result.design.study === 'museum' ? html`<th>Sites 0–3</th>` : ''}
          </tr>
        </thead>
        <tbody>
          ${t.branches.map(
            (b) =>
              html`<tr>
                <td>${b.label}</td>
                <td>${pct(b.before.forward)}</td>
                <td>${pct(b.before.reverse)}</td>
                <td>${pct(b.after.compatibility)}</td>
                ${
                  b.artifacts
                    ? html`<td>${b.artifacts.map((x) => (x === null ? '–' : 'αβγδ'[x])).join(' ')}</td>`
                    : ''
                }
              </tr>`,
          )}
        </tbody>
      </table>
    </div>`;
}
export function mountCulture(
  root: HTMLElement,
  download: (name: string, body: string, mime: string) => void,
) {
  if (root.childElementCount) return;
  setSafeHtml(
    root,
    html`<div class="page-wrap culture">
      <h2 class="page-title">Culture Lab</h2>
      <p>
        Train once per seed. Compare inheritance, communication and memory under controlled
        interventions.
      </p>
      <div class="cl-row">
        ${Object.entries(protocols).map(
          ([id, [title]]) => html`<button class="btn-secondary" data-study="${id}">${title}</button>`,
        )}
      </div>
      <h3>Experimental · Transmission</h3>
      <div class="cl-row">${choices()}</div>
      <form class="surface-block">
        <div id="legacy">
          <h3></h3>
          <p></p>
          <div class="cl-fields">
            ${(
              [
                ['seed', 'Base seed', 1, 4294967295],
                ['trials', 'Paired trials', 1, 100],
                ['rounds', 'Training rounds', 100, 4000],
                ['interval', 'Break rounds', 1, 1000],
                ['budget', 'Example limit', 1, 32],
                ['cost', 'Cost per example', 0, 1],
              ] as const
            ).map(
              ([key, label, min, max]) =>
                html` <label
                  >${label}<input
                    class="ui-input"
                    type="number"
                    required
                    name="${key}"
                    min="${min}"
                    max="${max}"
                    step="${key === 'cost' ? '0.001' : 1}"
                    value="${key === 'interval' ? initial.interval : defaults[key]}"
                /></label>`,
            )}
          </div>
          <label hidden
            >Symbols<select name="symbols" class="ui-input">
              <option value="4">4 symbols + a binary mark</option>
              <option value="2">2 symbols + a binary mark</option>
            </select></label
          >
          <fieldset hidden>
            <legend>Edited branch · clear selected sites before exposure</legend>
            ${[0, 1, 2, 3].map(
              (i) => html`<label><input type="checkbox" value="${1 << i}" /> Site ${i}</label>`,
            )}
          </fieldset>
        </div>
        <div id="protocol" hidden></div>
        <button class="btn-primary" type="submit">Compare branches</button>
        <button id="cl-stop" hidden type="button" class="btn-secondary">Cancel</button>
      </form>
      <section aria-live="polite" id="cl-output"></section>
    </div>`,
  );
  const form = root.querySelector('form')!;
  const output = root.querySelector<HTMLElement>('#cl-output')!;
  const buttons = root.querySelectorAll<HTMLButtonElement>('[data-study]');
  let study: Study | Intervention = defaults.study;
  form.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked = true;
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  let protocol = '';
  const host = form.querySelector<HTMLElement>('#protocol')!;
  const legacy = form.querySelector<HTMLElement>('#legacy')!;
  const stop = form.querySelector<HTMLButtonElement>('#cl-stop')!;
  stop.onclick = () => {
    resetOutput();
    output.textContent = 'Cancelled.';
  };
  const extraButtons = root.querySelectorAll<HTMLButtonElement>('[data-protocol]');
  for (const button of extraButtons)
    button.onclick = () => {
      resetOutput();
      protocol = button.dataset.protocol!;
      legacy.hidden = true;
      legacy.querySelectorAll('input,select').forEach((x) => x.setAttribute('disabled', ''));
      buttons.forEach((x) => x.setAttribute('aria-pressed', 'false'));
      extraButtons.forEach((x) => x.setAttribute('aria-pressed', String(x === button)));
      host.hidden = false;
      configure(host, protocol);
    };
  let revision = 0;
  let cancel: (() => void) | undefined;
  function resetOutput() {
    revision++;
    cancel?.();
    cancel = undefined;
    stop.hidden = true;
    submit.disabled = false;
    output.removeAttribute('aria-busy');
    output.replaceChildren();
  }

  function compare(design: Design | Settings | Transmission) {
    resetOutput();
    const request = revision;
    stop.hidden = false;
    submit.disabled = true;
    output.textContent = 'Comparing branches…';
    output.setAttribute('aria-busy', 'true');
    function finish(data: CultureReply) {
      if (request !== revision) return;
      resetOutput();
      if (data.kind === 'error') output.textContent = data.message;
      else if (data.kind === 'intervention') renderIntervention(output, data.result, download);
      else if (data.kind === 'transmission') renderTransmission(output, data.result, download);
      else renderStudy(data.result);
    }

    function runLocally() {
      if (request !== revision) return;
      cancel?.();
      const steps = localComparison(design);
      let timer = window.setTimeout(advance, 0);
      cancel = () => window.clearTimeout(timer);
      function advance() {
        if (request !== revision) return;
        const deadline = performance.now() + 8;
        try {
          do {
            const step = steps.next();
            if (step.done) return finish(step.value);
          } while (performance.now() < deadline);
          timer = window.setTimeout(advance, 0);
        } catch (error) {
          finish({ kind: 'error', message: String(error) });
        }
      }
    }

    try {
      const worker = new CultureWorker();
      let timeout = window.setTimeout(runLocally, 1200);
      cancel = () => {
        window.clearTimeout(timeout);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        worker.terminate();
      };
      worker.onerror = worker.onmessageerror = runLocally;
      worker.onmessage = ({ data }: MessageEvent<CultureReply | { kind: 'ready' }>) => {
        if (request !== revision) return;
        if (data.kind !== 'ready') return finish(data);
        window.clearTimeout(timeout);
        try {
          timeout = window.setTimeout(runLocally, 60000);
          worker.postMessage(design);
        } catch {
          runLocally();
        }
      };
    } catch {
      runLocally();
    }
  }

  function select(id: Study | Intervention) {
    protocol = '';
    host.replaceChildren();
    host.hidden = true;
    legacy.hidden = false;
    extraButtons.forEach((x) => x.setAttribute('aria-pressed', 'false'));
    const extra = id in interventionProtocols;
    const rounds = form.querySelector<HTMLInputElement>('[name=rounds]')!;
    rounds.min = extra ? '10' : '100';
    if (rounds.valueAsNumber < Number(rounds.min)) rounds.value = rounds.min;
    const symbols = form.querySelector('select')!;
    symbols.disabled = id !== 'channel';
    symbols.parentElement!.hidden = symbols.disabled;

    form.querySelector('fieldset')!.hidden = id !== 'museum';
    study = id;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.study === id)));
    form.querySelector('h3')!.textContent = protocols[id][1];
    form.querySelector('p')!.textContent = protocols[id][2];
    for (const field of form.querySelectorAll('input')) {
      field.disabled =
        (field.name === 'cost' && id !== 'school') ||
        (field.name === 'interval' && id !== 'resume') ||
        (field.name === 'budget' && (extra || id === 'museum'));
      field.parentElement!.hidden = field.disabled;
    }
    resetOutput();
  }
  buttons.forEach((b) => (b.onclick = () => select(b.dataset.study as Study | Intervention)));
  select(study);
  form.oninput = () => {
    const stale = !!output.childElementCount || submit.disabled;
    resetOutput();
    if (stale) output.textContent = 'Settings changed. Compare again for current results.';
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (protocol) return compare(readDesign(host, protocol));
    if (study === 'channel' || study === 'ritual' || study === 'resume') {
      const settings = { ...initial, study };
      const fields = new FormData(form);
      for (const name of ['rounds', 'trials', 'seed', 'interval', 'symbols'] as const)
        if (fields.has(name)) settings[name] = Number(fields.get(name));
      compare(settings);
      return;
    }
    const design: Design = { ...defaults, study };
    if (study === 'museum')
      design.erasedSites = Array.from(form.querySelectorAll<HTMLInputElement>('input:checked')).reduce(
        (mask, f) => mask | Number(f.value),
        0,
      );
    for (const field of form.querySelectorAll<HTMLInputElement>('input[type=number]:enabled'))
      design[field.name as Exclude<keyof Design, 'study'>] = field.valueAsNumber;
    compare(design);
  };

  function renderStudy(result: Result) {
    const { design } = result;
    setSafeHtml(output, report(result));
    output.querySelector<HTMLButtonElement>('#cl-export')!.onclick = () =>
      download(
        'culture-' + design.study + '-' + design.seed + '.json',
        JSON.stringify(result),
        'application/json',
      );
    const trial = output.querySelector('select')!;
    const inspect = () =>
      setSafeHtml(output.querySelector('#cl-detail')!, checkpoint(result, Number(trial.value)));
    trial.onchange = inspect;
    inspect();
  }
}

function* localComparison(design: Design | Settings | Transmission): Generator<void, CultureReply> {
  if ('practice' in design) return { kind: 'transmission', result: yield* steps(design) };
  if ('budget' in design) return { kind: 'study', result: yield* studySteps(design) };
  return { kind: 'intervention', result: yield* interventionSteps(design) };
}
