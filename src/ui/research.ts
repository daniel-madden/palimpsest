import { EXPORT_SCHEMA_VERSION, type SimulationSnapshot, type GenerationMetrics } from '../engine/types.ts';
import { html, setSafeHtml } from './safeHtml.ts';
import { accuracy } from './interpretation.ts';

const chartMetrics = {
  evalAccuracy: 'Test accuracy',
  ablatedAccuracy: 'Random delivery',
  normalizedMutualInformation: 'Target–symbol association (NMI)',
  ancestralSimilarityPrev: 'Similarity to parent',
  semanticDriftStep: 'Change since parent',
} as const;

export const metrics = Object.freeze({
  chanceBaseline: 'A uniform guess succeeds once per number of possible targets, on average.',
  ablationDelta: 'Intact minus randomized accuracy. A large positive gap suggests reliance on messages.',
  learningEfficiencyAUC: 'Mean practice reward from 0 to 1. This includes exploratory choices.',
  earlyTrainingAccuracy: 'Correct guesses in the first fifth of practice. Compare successors against a no-records baseline.',
  stepsToCriterion: 'First qualifying practice window (up to 50 rounds). Missing means the threshold was never reached.',
  mutualInformationBits: 'How much a message reduces uncertainty about the target, in bits. Small samples can inflate the estimate.',
  compatibilityWithPrev: 'Average test accuracy when senders and receivers from neighboring generations swap partners. Compare with chance.',
  archiveReplayFactor: 'Updates per distinct record read. Repeated use does not add independent observations.',
  converged: 'Final accuracy reached 70% of the gap from chance to the channel ceiling. This threshold does not establish significance.',
  evalAccuracy: 'Correct guesses with learning and exploration paused. Compare with chance.',
  ablatedAccuracy: 'Same targets with randomized delivery. Compare with intact delivery.',
  normalizedMutualInformation: 'NMI measures target–symbol association. High association alone cannot show successful decoding.',
  ancestralSimilarityPrev: 'Similarity to the preceding generation’s symbol use on shared targets.',
  semanticDriftStep: 'Change since the preceding generation. Larger values mean more change.',
} satisfies Partial<Record<keyof GenerationMetrics, string>>);

export function researchNotes(s: SimulationSnapshot, environment: string, saved: boolean, title: string) {
  const last = s.completedGenerations.at(-1);
  const chance = 1 / s.config.numStates;
  return html`
    <details id="manifest">
      <summary>Reproduce this run · seed ${s.config.seed}</summary>
      <p>${title}</p>
      <p>${saved ? 'Current reader' : 'Engine'} v${s.softwareVersion} · JSON schema ${EXPORT_SCHEMA_VERSION} · ${environment}</p>
      <p>${s.config.mode === 'locked_experiment' ? 'Locked mode blocks mid-run interventions.' : 'Sandbox allows interventions.'}
      Recorded interventions: ${s.interventions.length}. ${s.interventions.length ? 'Settings alone cannot recreate these interventions.' : 'Use the same settings and seed with Verify Replay to compare two fresh runs.'}</p>
      <p>Random generator: Mulberry32 with derived streams. Source revision is not recorded. Reusing the same seed does not add independent evidence.</p>
      <p>Only the sender sees the target. The receiver guesses from the delivered symbol. Testing freezes learning and disables exploration.</p>
      <p>${s.rawObservationsTruncated ? 'Observation log truncated. Dropped: ' + s.rawObservationsDropped : saved ? 'Reopened results omit raw observations.' : 'Raw observation recording: ' + (s.config.recordRawObservations ? 'enabled' : 'disabled')}</p>
      <pre>${JSON.stringify({ applied: s.config, interventions: s.interventions }, null, 2)}</pre>
    </details>
    <p>Guessing baseline: ${(100 * chance).toFixed(1)}%. ${last ? 'Latest test: ' + accuracy(last.evalAccuracy, chance, last.evalSampleCount) + '. A single run cannot establish repeatability.' : 'No completed test yet.'}</p>
    <details id="metric-guide"><summary>How to read the measures</summary>
      ${Object.entries(metrics).map(([key, text]) => html`<p>${text} <code>(${key})</code></p>`)}
    </details>`;
}

export function chartTables(s: SimulationSnapshot) {
  const rows = s.liveLearningCurve;
  const latest = rows.at(-1);
  const pct = (v: number) => (100 * v).toFixed(2) + '%';
  setSafeHtml(document.getElementById('learning-data')!, html`
    <p>Global round vs. correct guesses over up to 40 practice rounds within each generation.
    ${latest ? 'Latest window: ' + pct(latest.rollingAccuracy) + '.' : 'Waiting for practice.'}
    Test markers are listed by generation below.</p>
    <details><summary>Practice data (${rows.length} points)</summary>
      <table class="data-table"><caption>Practice accuracy</caption>
        <thead><tr><th>Generation</th><th>Global round</th><th>Rolling accuracy</th></tr></thead>
        <tbody>${rows.map(p => html`<tr><td>${p.generation}</td><td>${p.globalStep}</td><td>${pct(p.rollingAccuracy)}</td></tr>`)}</tbody>
      </table>
    </details>`);
  setSafeHtml(document.getElementById('generation-data')!, html`
    <p>Generation vs. scores from 0 to 1. The chance line applies to accuracy only. A dash means unavailable.</p>
    <details><summary>Test data by generation</summary>
      <table class="data-table"><caption>Frozen test scores and communication measures</caption>
        <thead><tr><th>Generation</th><th>Round</th>${Object.values(chartMetrics).map(label => html`<th>${label}</th>`)}</tr></thead>
        <tbody>${s.completedGenerations.map(g => html`<tr><td>${g.generation}</td><td>${g.learningCurve.at(-1)?.globalStep ?? '—'}</td>
          ${(Object.keys(chartMetrics) as (keyof typeof chartMetrics)[]).map(key => html`<td>${g[key]?.toFixed(4) ?? '—'}</td>`)}</tr>`)}</tbody>
      </table>
    </details>`);
}
