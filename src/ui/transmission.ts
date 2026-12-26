import { bounds, catalog, type Report } from '../engine/transmission/index.ts';
import { defaults } from '../engine/transmission/core.ts';
import { html, setSafeHtml } from './safeHtml.ts';
const number = (x: number | null | undefined) => (x == null ? '—' : x.toFixed(4));
const pct = (n: number | null) => (n === null ? '—' : (100 * n).toFixed(1) + '%');
const labels = {
  rounds: 'Founder rounds',
  seed: 'Base seed',
  trials: 'Paired trials',
  practice: 'Later rounds',
  agents: 'Agents per role',
  exposure: 'Replay opportunities',
  capacity: 'Archive records',
  symbols: 'Symbols',
  rare: 'Founder P(target 0)',
  target: 'Target index',
  cost: 'Cost',
  noise: 'Noise',
  width: 'Kernel width',
  centers: 'Centers',
  offset: 'Initial spread',
  bins: 'Plot bins',
  generations: 'Generations',
  screen: 'Screen B (1 yes, 0 no)',
};
export const choices = () =>
  Object.entries(catalog).map(
    ([id, [title]]) =>
      html`<button type="button" class="btn-secondary" data-protocol="${id}" aria-pressed="false">
        ${title}
      </button>`,
  );
export function configure(host: HTMLElement, id: string) {
  const [, question, limit] = catalog[id]!;
  const fields = (keys: (keyof typeof bounds)[]) =>
    keys.map((k) => {
      const [min, ceiling, step] = bounds[k];
      const max =
        id === 'confluence' && k === 'trials'
          ? 5
          : id === 'confluence' && k === 'practice'
            ? 800
            : ceiling;
      return html`<label
        >${labels[k]} (${min}–${max})<input
          class="ui-input"
          type="number"
          name="${k}"
          required
          min="${min}"
          max="${max}"
          step="${step}"
          value="${defaults[k]}"
      /></label>`;
    });
  const advanced: (keyof typeof bounds)[] = ['practice', 'capacity', 'exposure'];
  if (id === 'repair') advanced.push('cost');
  else if (id === 'analog') advanced.push('noise', 'width', 'bins', 'centers', 'offset');
  else {
    advanced.push('agents');
    if (id !== 'ratchet') advanced.push('symbols');
    if (!['bargain', 'ratchet'].includes(id)) advanced.push('rare');
    if (id === 'lastWord') advanced.push('target');
    if (id === 'ratchet') advanced.push('generations', 'cost', 'noise');
    if (id === 'confluence') advanced.push('generations', 'screen');
  }
  setSafeHtml(
    host,
    html`<h3>${question}</h3>
      <p>
        ${limit} Four targets. Large comparisons may take longer. Export before switching or editing.
      </p>
      <div class="cl-fields">${fields(['seed', 'trials', 'rounds'])}</div>
      <details>
        <summary>Advanced controls</summary>
        <div class="cl-fields">${fields(advanced)}</div>
      </details>`,
  );
}
export function readDesign(host: HTMLElement, study: string) {
  const d = { ...defaults, study, agents: ['repair', 'analog'].includes(study) ? 1 : defaults.agents };
  for (const input of host.querySelectorAll('input'))
    d[input.name as keyof typeof bounds] = input.valueAsNumber;
  return d;
}
export function renderTransmission(
  host: HTMLElement,
  r: Report,
  download: (name: string, body: string, mime: string) => void,
) {
  const [title, , limit] = catalog[r.design.study]!;
  setSafeHtml(
    host,
    html`<h3>${title} · ${r.trials.length} independent histories</h3>
      <p>Unsaved · ${limit} Chance under uniform guessing 25%. Arrows always start with the sender.</p>
      <button class="btn-secondary" id="cl-export">Export evidence · JSON</button>
      <div class="trans-scroll" tabindex="0">
        <table>
          <caption>
            Paired differences · left minus right, in original units. SE uses independent histories.
          </caption>
          <thead>
            <tr>
              <th>Measure</th>
              <th>Left</th>
              <th>Right</th>
              <th>Δ</th>
              <th>SE</th>
              <th>Pairs</th>
            </tr>
          </thead>
          <tbody>
            ${r.contrasts.map(
              (x) =>
                html`<tr>
                  <th>${x.metric}</th>
                  <td>${x.left}</td>
                  <td>${x.right}</td>
                  <td>${number(x.paired?.estimate)}</td>
                  <td>${number(x.paired?.se)}</td>
                  <td>${x.paired?.n ?? 0} / ${r.trials.length}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <details>
        <summary>Active settings</summary>
        <pre>${JSON.stringify(r.design, null, 2)}</pre>
      </details>
      <div class="trans-scroll" tabindex="0">
        <table>
          <caption>
            Mean internal accuracy by stage and final cross-play. Δ is A → current immediately after
            exposure minus ${r.reference}, ± one paired standard error.
          </caption>
          <thead>
            <tr>
              ${['Branch', 'Before', 'Exposed', 'Practiced', 'A → current', 'Current → A', 'Δ ± SE'].map((x) => html`<th>${x}</th>`)}
            </tr>
          </thead>
          <tbody>
            ${r.summary.map(
              (x) =>
                html`<tr>
                  <th scope="row">${x.label}</th>
                  ${[x.before, x.post, x.final, x.incoming, x.outgoing].map((y) => html`<td>${pct(y)}</td>`)}
                  <td>${pct(x.pairedPostIncoming.estimate)} ± ${pct(x.pairedPostIncoming.se)}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
      <label
        >History
        <select class="ui-input" id="cl-trial">
          ${r.trials.map((t, i) => html`<option value="${i}">${i + 1} · ${t.seed}</option>`)}
        </select></label
      >
      <label
        >Branch
        <select class="ui-input" id="tx-branch">
          ${r.summary.map((s, i) => html`<option value="${i}">${s.label}</option>`)}
        </select></label
      >
      <section id="tx-detail"></section>`,
  );
  host.querySelector<HTMLButtonElement>('#cl-export')!.onclick = () =>
    download(r.design.study + '.json', JSON.stringify(r), 'application/json');
  const trial = host.querySelector<HTMLSelectElement>('#cl-trial')!,
    branch = host.querySelector<HTMLSelectElement>('#tx-branch')!;
  function inspect() {
    const t = r.trials[+trial.value]!,
      b = t.branches[+branch.value]!;
    setSafeHtml(
      host.querySelector('#tx-detail')!,
      html`<p>
          ${b.detail.other ? 'Unselected control. Below are the screened pair scores.' : ''} Founder A →
          B ${pct(t.compatibility.founderOut)} · B → A ${pct(t.compatibility.founderIn)}
          ${r.design.screen ? (t.screening?.qualified ? '· screening passed' : '· screening failed, last candidate retained') : ''}
        </p>
        ${t.screening && r.design.study === 'confluence' ? html`<p>Founder target modes (A/B) · ${t.screening.disputes.map(([x, y], i) => 'T' + i + ' ' + (x ?? '?') + '/' + (y ?? '?')).join(' · ')}. Rejected candidates ${t.screening.rejected.length}.</p>` : ''}
        <div class="trans-scroll" tabindex="0">
          <table>
            <caption>
              Frozen directional scores · — unavailable
            </caption>
            <thead>
              <tr>
                <th>Stage</th>
                ${['Current → current', 'Parent → current', 'Current → parent', 'A → current', 'Current → A', 'B → current', 'Current → B'].map((x) => html`<th>${x}</th>`)}
              </tr>
            </thead>
            <tbody>
              ${[b.before, b.post, b.final].map(
                (x, i) =>
                  html`<tr>
                    <th>${['Before', 'Exposed', 'Practiced'][i]}</th>
                    ${[x.internal, x.parentIn, x.parentOut, x.founderIn, x.founderOut, x.otherIn, x.otherOut].map((n) => html`<td>${pct(n)}</td>`)}
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>
        ${
          b.metrics
            ? html`<dl class="tx-grid">
                ${Object.entries(b.metrics).map(
                  ([k, v]) =>
                    html`<div>
                      <dt>${k}</dt>
                      <dd>${Number.isInteger(v) ? v : number(v)}</dd>
                    </div>`,
                )}
              </dl>`
            : ''
        }
        ${extras(b.detail)}
        <details>
          <summary>Measurements, exposures and policies</summary>
          <pre>
${JSON.stringify({ screening: t.screening, founders: t.compatibility, ...b }, null, 2)}</pre>
        </details>`,
    );
  }
  trial.onchange = branch.onchange = inspect;
  inspect();
}

function extras(detail: Record<string, unknown>) {
  const chain = detail.chain as
    | {
        g: number;
        post: { internal: number };
        final: { internal: number };
        winners?: string[];
        hybrid?: boolean;
        reached?: number | null;
      }[]
    | undefined;
  const density = (detail.final as { density?: number[][] } | undefined)?.density;
  const visible = detail.visible as Record<string, number>[] | undefined;
  const curve = detail.curve as { step: number; accuracy: number }[] | undefined;
  return html` ${
    chain
      ? html`<div class="trans-scroll" tabindex="0">
          <table>
            <caption>
              Descendant checkpoints
            </caption>
            <thead>
              <tr>
                <th>G</th>
                <th>Pre-practice</th>
                <th>Final</th>
                <th>${chain[0]?.winners ? 'Targets 0–3' : 'Sustained by round'}</th>
              </tr>
            </thead>
            <tbody>
              ${chain.map(
                (x) =>
                  html`<tr>
                    <th>${x.g}</th>
                    <td>${pct(x.post.internal)}</td>
                    <td>${pct(x.final.internal)}</td>
                    <td>${x.winners?.join(' · ') ?? x.reached ?? 'Censored'}</td>
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>`
      : ''
  }
  ${
    density
      ? html`<div class="trans-scroll" tabindex="0">
          <table>
            <caption>
              Final signal density · bin left edge on [0,1]
            </caption>
            <thead>
              <tr>
                <th>Target</th>
                ${density[0]!.map((_, i) => html`<th>${(i / density[0]!.length).toFixed(3)}</th>`)}
              </tr>
            </thead>
            <tbody>
              ${density.map(
                (row, i) =>
                  html`<tr>
                    <th>${i}</th>
                    ${row.map((x) => html`<td>${x.toFixed(2)}</td>`)}
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>`
      : ''
  }
  ${visible ? html`<p>Learner-visible example · ${visible.length ? JSON.stringify(visible[0]) : 'none'}</p>` : ''}
  ${
    curve?.length
      ? html`<details>
          <summary>Practice curve · round and accuracy</summary>
          <div class="trans-scroll" tabindex="0">
            <table>
              <tbody>
                ${curve.map(
                  (x) =>
                    html`<tr>
                      <th>${x.step}</th>
                      <td><meter min="0" max="1" value="${x.accuracy}"></meter> ${pct(x.accuracy)}</td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>
        </details>`
      : ''
  }`;
}
