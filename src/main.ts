/**
 * PALIMPSEST — Desktop Scientific Studio Application Controller
 *
 * Spotify-inspired navigation & playback transport paired with Photoshop-style
 * resizable panels and a contextual right inspector. Preserves the headless
 * deterministic simulation engine and Web Worker execution architecture.
 */

import './styles/lab.css';
import { SELF_TEST_DEFINITIONS, type SelfTestResult } from './engine/selfTests.ts';
import {
  ALL_CONDITIONS,
  CONDITION_DESCRIPTIONS,
  CONDITION_LABELS,
  CONDITION_SHORT_LABELS,
  SOFTWARE_VERSION,
  type AgentArchitecture,
  type ExperimentalCondition,
  type ExperimentMode,
  type ExperimentSuiteResult,
  type SimulationConfig,
  type SimulationSnapshot,
} from './engine/types.ts';
import {
  renderGenerationMetricsChart,
  renderLearningCurveChart,
  renderSuiteComparisonChart,
} from './ui/charts.ts';
import { renderGenealogySVG } from './ui/genealogy.ts';
import { HELP_SECTIONS } from './ui/helpContent.ts';
import { icon } from './ui/icons.ts';
import {
  renderAgentInspectorHTML,
  renderAgentInspectorPanel,
  renderArchiveInspectorHTML,
  renderSymbolMeaningPanel,
} from './ui/inspector.ts';
import { LayoutController } from './ui/layoutPersistence.ts';
import {
  buildPresetSuiteConfig,
  EXPERIMENT_PRESETS,
  getPresetById,
  interpretCompletedRun,
  type ExperimentPreset,
  type PresetId,
} from './ui/presets.ts';
import { ResultsStore, type SavedResultEntry } from './ui/resultsStore.ts';
import { WorldViewport, type ViewportSelection } from './viz/WorldViewport.ts';
import type {
  MainToWorkerMessage,
  SimulationSpeed,
  WorkerToMainMessage,
} from './worker/protocol.ts';

type WorkspaceView =
  | 'home'
  | 'experiments'
  | 'experiment'
  | 'results'
  | 'selftests'
  | 'help';

type ExperimentSubtab = 'simulation' | 'results' | 'communication' | 'genealogy';

const worker = new Worker(new URL('./worker/simWorker.ts', import.meta.url), {
  type: 'module',
});

const resultsStore = new ResultsStore();

// Application state
let activeView: WorkspaceView = 'home';
let activePreset: ExperimentPreset = EXPERIMENT_PRESETS[0]!;
let activeSubtab: ExperimentSubtab = 'simulation';
let activeConfig: SimulationConfig = { ...activePreset.config };
let currentSnapshot: SimulationSnapshot | null = null;
let currentSuiteResult: ExperimentSuiteResult | null = null;
let currentSelection: ViewportSelection = null;
let inspectedGeneration: number | null = null;
let selectedResultId: string | null = null;
let compareResultIds: string[] = [];

let isPlaying = false;
let isSuiteRunning = false;
let suiteProgressText = '';
let isDemoActive = false;
let isSelfTestsRunning = false;
let selfTestResults: SelfTestResult[] = SELF_TEST_DEFINITIONS.map((d) => ({
  ...d,
  status: 'not_run',
  observed: 'Not yet executed.',
  durationMs: null,
}));
let replayBanner: { state: 'idle' | 'running' | 'ok' | 'err'; text: string } = {
  state: 'idle',
  text: '',
};
let lastSavedRunKey = '';
let currentInspectorKey = '';
let showLiveInspectorUpdates = true;

// DOM helpers
const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
};

const els = {
  app: byId<HTMLDivElement>('app'),
  topTitle: byId<HTMLHeadingElement>('top-workspace-title'),
  brandHomeLink: byId<HTMLAnchorElement>('brand-home-link'),
  btnToggleLeft: byId<HTMLButtonElement>('btn-toggle-left'),
  btnToggleRight: byId<HTMLButtonElement>('btn-toggle-right'),
  btnTopHelp: byId<HTMLButtonElement>('btn-top-help'),
  btnTopSettings: byId<HTMLButtonElement>('btn-top-settings'),
  btnCloseSettings: byId<HTMLButtonElement>('btn-close-settings'),
  settingsPopover: byId<HTMLDivElement>('settings-popover'),
  settingSignals: byId<HTMLInputElement>('setting-signals'),
  settingLiveInspector: byId<HTMLInputElement>('setting-live-inspector'),
  btnResetLayout: byId<HTMLButtonElement>('btn-reset-layout'),
  btnClearResults: byId<HTMLButtonElement>('btn-clear-results'),
  drawerBackdrop: byId<HTMLDivElement>('drawer-backdrop'),

  leftNavContent: byId<HTMLDivElement>('left-nav-content'),
  resizeLeft: byId<HTMLDivElement>('resize-left'),
  resizeRight: byId<HTMLDivElement>('resize-right'),

  viewHome: byId<HTMLElement>('view-home'),
  viewExperiments: byId<HTMLElement>('view-experiments'),
  viewExperiment: byId<HTMLElement>('view-experiment'),
  viewResults: byId<HTMLElement>('view-results'),
  viewSelftests: byId<HTMLElement>('view-selftests'),
  viewHelp: byId<HTMLElement>('view-help'),

  expSubbarMeta: byId<HTMLDivElement>('experiment-subbar-meta'),
  demoBanner: byId<HTMLDivElement>('demo-banner'),
  subpanelSimulation: byId<HTMLDivElement>('subpanel-simulation'),
  subpanelResults: byId<HTMLDivElement>('subpanel-results'),
  subpanelCommunication: byId<HTMLDivElement>('subpanel-communication'),
  subpanelGenealogy: byId<HTMLDivElement>('subpanel-genealogy'),

  viewportStage: byId<HTMLDivElement>('viewport-stage'),
  viewportHost: byId<HTMLDivElement>('viewport-host'),
  btnVpReset: byId<HTMLButtonElement>('btn-vp-reset'),
  btnVpFullscreen: byId<HTMLButtonElement>('btn-vp-fullscreen'),

  expResultsSummary: byId<HTMLDivElement>('exp-results-summary'),
  chartLearning: byId<HTMLCanvasElement>('chart-learning'),
  chartGenerations: byId<HTMLCanvasElement>('chart-generations'),
  expSuiteContainer: byId<HTMLDivElement>('exp-suite-container'),
  chartSuite: byId<HTMLCanvasElement>('chart-suite'),
  expSuiteTable: byId<HTMLDivElement>('exp-suite-table'),
  commMatrixHost: byId<HTMLDivElement>('comm-matrix-host'),
  commAgentHost: byId<HTMLDivElement>('comm-agent-host'),
  genealogyHost: byId<HTMLDivElement>('genealogy-host'),
  generationTableHost: byId<HTMLDivElement>('generation-table-host'),

  inspectorKicker: byId<HTMLDivElement>('inspector-kicker'),
  inspectorTitle: byId<HTMLHeadingElement>('inspector-title'),
  btnClearSelection: byId<HTMLButtonElement>('btn-clear-selection'),
  inspectorBody: byId<HTMLDivElement>('inspector-body'),

  transportBar: byId<HTMLElement>('transport-bar'),
  transportExpName: byId<HTMLDivElement>('transport-exp-name'),
  transportExpSub: byId<HTMLDivElement>('transport-exp-sub'),
  btnTransportRestart: byId<HTMLButtonElement>('btn-transport-restart'),
  btnTransportPlay: byId<HTMLButtonElement>('btn-transport-play'),
  btnTransportStep: byId<HTMLButtonElement>('btn-transport-step'),
  btnTransportNextGen: byId<HTMLButtonElement>('btn-transport-nextgen'),
  transportStepCurr: byId<HTMLSpanElement>('transport-step-curr'),
  transportStepTotal: byId<HTMLSpanElement>('transport-step-total'),
  transportProgressBar: byId<HTMLDivElement>('transport-progressbar'),
  transportProgressFill: byId<HTMLDivElement>('transport-progress-fill'),
  transportSpeed: byId<HTMLSelectElement>('transport-speed'),
};

// Mount crisp icons in static chrome
els.btnToggleLeft.innerHTML = icon('panelLeft', 16);
els.btnToggleRight.innerHTML = icon('panelRight', 16);
els.btnTopHelp.innerHTML = icon('help', 16);
els.btnTopSettings.innerHTML = icon('settings', 16);
els.btnCloseSettings.innerHTML = icon('close', 14);
els.btnClearSelection.innerHTML = icon('close', 14);
els.btnTransportRestart.innerHTML = icon('restart', 15);
els.btnTransportPlay.innerHTML = icon('play', 16);
els.btnTransportStep.innerHTML = icon('step', 15);
els.btnTransportNextGen.innerHTML = icon('nextGen', 15);

// Initialize Three.js read-only viewport
const viewport = new WorldViewport(els.viewportHost, (selection) => {
  currentSelection = selection;
  if (selection) {
    layout.ensureRightOpen();
  }
  renderInspector(true);
});

// Initialize Resizable / Collapsible Layout Controller
const layout = new LayoutController({
  appEl: els.app,
  leftHandle: els.resizeLeft,
  rightHandle: els.resizeRight,
  backdrop: els.drawerBackdrop,
  onLayoutChange: () => {
    requestAnimationFrame(() => {
      viewport.resize();
      redrawVisibleCharts();
    });
  },
});

function sendToWorker(msg: MainToWorkerMessage): void {
  worker.postMessage(msg);
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function computeTotalPlannedSteps(cfg: SimulationConfig): number {
  const archiveActive =
    cfg.condition === 'authentic_archive' ||
    cfg.condition === 'randomized_archive' ||
    cfg.condition === 'unrelated_archive' ||
    (cfg.condition === 'partial_deletion' && cfg.archiveDeletionFraction < 1);
  const archiveGens = Math.max(0, cfg.generations - 1);
  return (
    cfg.generations * cfg.trainingStepsPerGen +
    (archiveActive ? archiveGens * cfg.archiveExposureSteps : 0)
  );
}

function formatPct(val: number | null): string {
  return val === null ? '—' : `${(val * 100).toFixed(1)}%`;
}

function formatNum(val: number | null, digits = 3): string {
  return val === null ? '—' : val.toFixed(digits);
}

// ==========================================================================
// Left Navigation Library (Spotify-style)
// ==========================================================================

function renderLeftNavigation(): void {
  const resultCount = resultsStore.list().length;
  const selfTestPassCount = selfTestResults.filter((r) => r.status === 'pass').length;
  const selfTestBadge = selfTestResults.some((r) => r.status !== 'not_run')
    ? `${selfTestPassCount}/${selfTestResults.length}`
    : '';

  const navButton = (
    id: string,
    label: string,
    iconName: Parameters<typeof icon>[0],
    isActive: boolean,
    badge = '',
  ) => `
    <button
      type="button"
      class="nav-item ${isActive ? 'active' : ''}"
      data-nav="${id}"
      title="${label}"
      aria-current="${isActive ? 'page' : 'false'}"
    >
      ${icon(iconName, 16)}
      <span class="nav-item-text">${label}</span>
      ${badge ? `<span class="nav-badge">${badge}</span>` : ''}
    </button>
  `;

  els.leftNavContent.innerHTML = `
    <div class="nav-section">
      <div class="nav-section-label">Workspace</div>
      ${navButton('view:home', 'Home', 'home', activeView === 'home')}
      ${navButton('view:experiments', 'Experiments', 'flask', activeView === 'experiments')}
      ${navButton('view:results', 'Results', 'results', activeView === 'results', resultCount > 0 ? String(resultCount) : '')}
      ${navButton('view:help', 'Help', 'help', activeView === 'help')}
    </div>

    <div class="nav-section">
      <div class="nav-section-label">Experiment Library</div>
      ${EXPERIMENT_PRESETS.map((p) =>
        navButton(
          `preset:${p.id}`,
          p.shortTitle,
          p.icon,
          activeView === 'experiment' && activePreset.id === p.id,
        ),
      ).join('')}
    </div>

    <div class="nav-section">
      <div class="nav-section-label">Verification</div>
      ${navButton('view:selftests', 'Scientific Self-Tests', 'shield', activeView === 'selftests', selfTestBadge)}
    </div>
  `;

  els.leftNavContent.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.nav ?? '';
      layout.closeMobileDrawers();
      if (target.startsWith('preset:')) {
        const presetId = target.replace('preset:', '') as PresetId;
        openExperiment(presetId, { autoStartDemo: false });
      } else if (target.startsWith('view:')) {
        const view = target.replace('view:', '') as WorkspaceView;
        navigateToView(view);
      }
    });
  });
}

// ==========================================================================
// Workspace Routing
// ==========================================================================

function navigateToView(view: WorkspaceView): void {
  if (activeView === 'experiment' && view !== 'experiment' && isPlaying) {
    sendToWorker({ type: 'PAUSE' });
  }
  activeView = view;
  if (view !== 'experiment') {
    currentSelection = null;
    viewport.setSelection(null);
  }

  els.viewHome.hidden = view !== 'home';
  els.viewExperiments.hidden = view !== 'experiments';
  els.viewExperiment.hidden = view !== 'experiment';
  els.viewResults.hidden = view !== 'results';
  els.viewSelftests.hidden = view !== 'selftests';
  els.viewHelp.hidden = view !== 'help';

  const showTransport = view === 'experiment';
  els.transportBar.hidden = !showTransport;
  els.app.classList.toggle('no-transport', !showTransport);

  const titles: Record<WorkspaceView, string> = {
    home: 'Welcome',
    experiments: 'Experiments',
    experiment: `${activePreset.code}: ${activePreset.title}`,
    results: 'Results Library',
    selftests: 'Scientific Self-Tests',
    help: 'Help & Documentation',
  };
  els.topTitle.textContent = titles[view];

  renderLeftNavigation();
  if (view === 'home') renderHomeView();
  if (view === 'experiments') renderExperimentsCatalogView();
  if (view === 'results') renderResultsLibraryView();
  if (view === 'selftests') renderSelfTestsView();
  if (view === 'help') renderHelpView();
  if (view === 'experiment') {
    requestAnimationFrame(() => {
      viewport.resize();
      redrawVisibleCharts();
    });
  }

  renderInspector(true);
}

function openExperiment(
  presetId: PresetId,
  options: { autoStartDemo?: boolean; keepExistingIfSame?: boolean } = {},
): void {
  const preset = getPresetById(presetId);
  const switching = activePreset.id !== preset.id || !currentSnapshot;

  activePreset = preset;
  isDemoActive = Boolean(options.autoStartDemo);

  if (switching || !options.keepExistingIfSame || options.autoStartDemo) {
    activeConfig = { ...preset.config };
    currentSuiteResult = null;
    currentSelection = null;
    inspectedGeneration = null;
    replayBanner = { state: 'idle', text: '' };
    viewport.setSelection(null);
    sendToWorker({ type: 'INIT', config: activeConfig });
  }

  setExperimentSubtab('simulation');
  navigateToView('experiment');
  renderDemoBanner();

  if (options.autoStartDemo) {
    els.transportSpeed.value = '50';
    sendToWorker({ type: 'PLAY', speed: 50 });
  }
}

function setExperimentSubtab(tab: ExperimentSubtab): void {
  activeSubtab = tab;
  document.querySelectorAll<HTMLButtonElement>('.subtab-btn').forEach((btn) => {
    const active = btn.dataset.subtab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  els.subpanelSimulation.hidden = tab !== 'simulation';
  els.subpanelResults.hidden = tab !== 'results';
  els.subpanelCommunication.hidden = tab !== 'communication';
  els.subpanelGenealogy.hidden = tab !== 'genealogy';

  requestAnimationFrame(() => {
    if (tab === 'simulation') {
      viewport.resize();
    } else if (tab === 'results') {
      renderExperimentResultsSubtab();
    } else if (tab === 'communication') {
      renderExperimentCommunicationSubtab();
    } else if (tab === 'genealogy') {
      renderExperimentGenealogySubtab();
    }
  });
}

// ==========================================================================
// View Renderers: Home, Experiments, Results, Self-Tests, Help
// ==========================================================================

function renderPresetCard(preset: ExperimentPreset): string {
  return `
    <article class="preset-card">
      <div class="preset-card-top">
        <span class="preset-code">${preset.code}</span>
        <span class="preset-icon">${icon(preset.icon, 16)}</span>
      </div>
      <h3 class="preset-title">${preset.title}</h3>
      <p class="preset-question">${preset.researchQuestion}</p>
      <p class="preset-summary">${preset.summary}</p>
      <div class="preset-footer">
        <span class="muted-note">${CONDITION_SHORT_LABELS[preset.config.condition]} · ${preset.config.generations} gen</span>
        <button type="button" class="btn-secondary btn-sm" data-launch-preset="${preset.id}">
          Open ${icon('arrowRight', 13)}
        </button>
      </div>
    </article>
  `;
}

function renderHomeView(): void {
  els.viewHome.innerHTML = `
    <div class="home-container">
      <div class="hero-block">
        <div class="hero-kicker">Computational Communication Laboratory</div>
        <h2 class="hero-heading">Can information outlive its creators?</h2>
        <p class="hero-copy">
          PALIMPSEST is an interactive scientific laboratory where artificial agents learn to communicate,
          develop shared meanings, and encounter information left behind by earlier generations.
        </p>
        <p class="hero-copy">
          Through controlled experiments, you can investigate how communication emerges, how knowledge
          persists, and how inherited information influences behavior.
        </p>
        <p class="hero-reassurance">No programming experience is required to begin.</p>
        <div class="hero-actions">
          <button type="button" class="btn-primary" id="btn-home-demo">
            ${icon('play', 14)} Run the introductory demo
          </button>
          <button type="button" class="btn-secondary" id="btn-home-experiments">
            Explore experiments
          </button>
          <button type="button" class="btn-ghost" id="btn-home-help">
            Learn how PALIMPSEST works
          </button>
        </div>
      </div>

      <div class="section-heading-row">
        <h3 class="section-heading">Guided experiments</h3>
        <span class="section-sub">Each experiment runs the genuine deterministic simulation engine</span>
      </div>
      <div class="preset-grid">
        ${EXPERIMENT_PRESETS.map(renderPresetCard).join('')}
      </div>
    </div>
  `;

  els.viewHome.querySelector('#btn-home-demo')?.addEventListener('click', () => {
    openExperiment('first_contact', { autoStartDemo: true });
  });
  els.viewHome.querySelector('#btn-home-experiments')?.addEventListener('click', () => {
    navigateToView('experiments');
  });
  els.viewHome.querySelector('#btn-home-help')?.addEventListener('click', () => {
    navigateToView('help');
  });
  bindPresetLaunchButtons(els.viewHome);
}

function renderExperimentsCatalogView(): void {
  els.viewExperiments.innerHTML = `
    <div class="page-wrap" style="padding: 28px 34px 40px;">
      <div class="page-header">
        <div>
          <h2 class="page-title">Experiment Library</h2>
          <p class="page-subtitle">
            Start with guided protocols investigating emergence, channel ablation, and informational inheritance,
            or configure bespoke studies in the Custom Laboratory.
          </p>
        </div>
      </div>
      <div class="preset-grid">
        ${EXPERIMENT_PRESETS.map(renderPresetCard).join('')}
      </div>
    </div>
  `;
  bindPresetLaunchButtons(els.viewExperiments);
}

function bindPresetLaunchButtons(container: HTMLElement): void {
  container.querySelectorAll<HTMLButtonElement>('[data-launch-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.launchPreset as PresetId;
      openExperiment(id, { autoStartDemo: false });
    });
  });
}

function renderDemoBanner(): void {
  if (!isDemoActive || activeView !== 'experiment') {
    els.demoBanner.hidden = true;
    return;
  }

  const snap = currentSnapshot;
  const chancePct = snap ? (100 / snap.config.numStates).toFixed(0) : '25';
  els.demoBanner.hidden = false;

  if (!snap || snap.globalStep === 0) {
    els.demoBanner.innerHTML = `
      <div class="demo-banner-text">
        <span class="demo-banner-title">Introductory Demo · Experiment 01: First Contact</span>
        <span class="demo-banner-body">Senders (left) observe a target shape and transmit a discrete symbol. Receivers (right) see only the symbol and guess the shape.</span>
      </div>
      <div class="demo-banner-actions">
        <button type="button" class="btn-ghost btn-sm" id="btn-demo-exit">Exit demo</button>
      </div>
    `;
  } else if (!snap.isComplete) {
    const recent = snap.liveLearningCurve[snap.liveLearningCurve.length - 1];
    const recentStr = recent ? `${(recent.rollingAccuracy * 100).toFixed(1)}%` : 'measuring…';
    els.demoBanner.innerHTML = `
      <div class="demo-banner-text">
        <span class="demo-banner-title">Demo running · Step ${snap.globalStep} / ${computeTotalPlannedSteps(snap.config)}</span>
        <span class="demo-banner-body">Recent coordination: <strong>${recentStr}</strong> vs. random chance baseline (${chancePct}%). Click any agent to inspect its live lookup table, or pause anytime with Space.</span>
      </div>
      <div class="demo-banner-actions">
        <button type="button" class="btn-ghost btn-sm" id="btn-demo-exit">Exit demo</button>
      </div>
    `;
  } else {
    const interp = interpretCompletedRun(activePreset, snap.completedGenerations);
    els.demoBanner.innerHTML = `
      <div class="demo-banner-text">
        <span class="demo-banner-title">Demo complete · ${interp.headline}</span>
        <span class="demo-banner-body">${interp.summary}</span>
      </div>
      <div class="demo-banner-actions">
        <button type="button" class="btn-secondary btn-sm" id="btn-demo-results">Inspect results</button>
        <button type="button" class="btn-primary btn-sm" id="btn-demo-next">Next: Radio Silence ${icon('arrowRight', 13)}</button>
        <button type="button" class="btn-ghost btn-sm" id="btn-demo-exit">Dismiss</button>
      </div>
    `;
  }

  els.demoBanner.querySelector('#btn-demo-exit')?.addEventListener('click', () => {
    isDemoActive = false;
    renderDemoBanner();
  });
  els.demoBanner.querySelector('#btn-demo-results')?.addEventListener('click', () => {
    setExperimentSubtab('results');
  });
  els.demoBanner.querySelector('#btn-demo-next')?.addEventListener('click', () => {
    openExperiment('radio_silence', { autoStartDemo: false });
  });
}

// ==========================================================================
// Experiment Subtabs: Results, Communication, Genealogy
// ==========================================================================

function renderExperimentResultsSubtab(): void {
  const snap = currentSnapshot;
  if (!snap) return;

  const latest = snap.completedGenerations[snap.completedGenerations.length - 1] ?? null;
  const chancePct = (100 / snap.config.numStates).toFixed(1);

  els.expResultsSummary.innerHTML = `
    <div class="metric-tile">
      <div class="metric-tile-label">Coordination accuracy</div>
      <div class="metric-tile-value">${latest ? formatPct(latest.evalAccuracy) : '—'}</div>
      <div class="metric-tile-sub">${latest ? `Frozen eval (N = ${latest.evalSampleCount})` : 'Awaiting evaluation'}</div>
    </div>
    <div class="metric-tile">
      <div class="metric-tile-label">Chance / Ablated</div>
      <div class="metric-tile-value">${latest ? formatPct(latest.ablatedAccuracy) : '—'}</div>
      <div class="metric-tile-sub">Chance baseline: ${chancePct}%</div>
    </div>
    <div class="metric-tile">
      <div class="metric-tile-label">Mutual information</div>
      <div class="metric-tile-value">${latest ? formatNum(latest.normalizedMutualInformation, 2) : '—'}</div>
      <div class="metric-tile-sub">${latest ? `${latest.mutualInformationBits.toFixed(2)} bits (NMI)` : 'I(S;M) —'}</div>
    </div>
    <div class="metric-tile">
      <div class="metric-tile-label">Learning efficiency</div>
      <div class="metric-tile-value">${latest ? formatNum(latest.learningEfficiencyAUC, 2) : '—'}</div>
      <div class="metric-tile-sub">${latest ? `Early 20%: ${formatPct(latest.earlyTrainingAccuracy)}` : 'AUC —'}</div>
    </div>
    <div class="metric-tile">
      <div class="metric-tile-label">Ancestral similarity</div>
      <div class="metric-tile-value">${latest ? formatPct(latest.ancestralSimilarityPrev) : '—'}</div>
      <div class="metric-tile-sub">${latest && latest.semanticDriftStep !== null ? `Drift: ${(latest.semanticDriftStep * 100).toFixed(1)}%` : 'Single generation'}</div>
    </div>
  `;

  renderLearningCurveChart(els.chartLearning, snap);
  renderGenerationMetricsChart(els.chartGenerations, snap.completedGenerations, snap.config.numStates);

  if (currentSuiteResult && currentSuiteResult.aggregates.length > 0) {
    els.expSuiteContainer.hidden = false;
    renderSuiteComparisonChart(els.chartSuite, currentSuiteResult);
    els.expSuiteTable.innerHTML = buildSuiteTableHTML(currentSuiteResult);
  } else {
    els.expSuiteContainer.hidden = true;
  }
}

function buildSuiteTableHTML(suite: ExperimentSuiteResult): string {
  const pm = (mean: number | null, sd: number | null, pct = false) => {
    if (mean === null) return '—';
    const s = sd ?? 0;
    return pct
      ? `${(mean * 100).toFixed(1)}% ± ${(s * 100).toFixed(1)}%`
      : `${mean.toFixed(3)} ± ${s.toFixed(3)}`;
  };

  return `
    <p class="muted-note" style="margin: 10px 0 8px;">
      Seed ${suite.suiteConfig.baseSeed} · ${suite.suiteConfig.trialsPerCondition} trials/condition ·
      Paired seeds: ${suite.suiteConfig.pairedSeeds ? 'Yes' : 'No'} ·
      Mean ± 1 sample SD across trials.
    </p>
    <table class="data-table">
      <thead>
        <tr>
          <th>Condition</th>
          <th>Trials</th>
          <th>Final Acc</th>
          <th>Ablated</th>
          <th>Post-Gen Early</th>
          <th>NMI</th>
          <th>Compat (Prev)</th>
          <th>Anc. Sim</th>
          <th>Drift</th>
        </tr>
      </thead>
      <tbody>
        ${suite.aggregates
          .map(
            (a) => `
          <tr>
            <td>${CONDITION_SHORT_LABELS[a.condition]}</td>
            <td class="mono">${a.trialCount}</td>
            <td class="mono">${pm(a.finalEvalAccuracyMean, a.finalEvalAccuracySD, true)}</td>
            <td class="mono">${pm(a.finalAblatedAccuracyMean, a.finalAblatedAccuracySD, true)}</td>
            <td class="mono">${pm(a.postGenEarlyAccuracyMean, a.postGenEarlyAccuracySD, true)}</td>
            <td class="mono">${pm(a.finalNMIMean, a.finalNMISD)}</td>
            <td class="mono">${pm(a.postGenCompatibilityPrevMean, a.postGenCompatibilityPrevSD, true)}</td>
            <td class="mono">${pm(a.postGenAncestralSimilarityPrevMean, a.postGenAncestralSimilarityPrevSD)}</td>
            <td class="mono">${pm(a.postGenSemanticDriftStepMean, a.postGenSemanticDriftStepSD)}</td>
          </tr>
        `,
          )
          .join('')}
      </tbody>
    </table>
  `;
}

function renderExperimentCommunicationSubtab(): void {
  if (!currentSnapshot) return;
  renderSymbolMeaningPanel(els.commMatrixHost, currentSnapshot, inspectedGeneration);
  const selectedId = currentSelection?.kind === 'agent' ? currentSelection.id : null;
  renderAgentInspectorPanel(els.commAgentHost, currentSnapshot, selectedId, (id) => {
    currentSelection = { kind: 'agent', id };
    viewport.setSelection(currentSelection);
    renderExperimentCommunicationSubtab();
    renderInspector(true);
  });
}

function renderExperimentGenealogySubtab(): void {
  if (!currentSnapshot) return;
  renderGenealogySVG(els.genealogyHost, currentSnapshot, inspectedGeneration, (gen) => {
    inspectedGeneration = gen;
    renderExperimentGenealogySubtab();
    setExperimentSubtab('communication');
  });

  const gens = currentSnapshot.completedGenerations;
  if (gens.length === 0) {
    els.generationTableHost.innerHTML =
      '<div class="empty-state">No completed generations recorded yet.</div>';
    return;
  }

  els.generationTableHost.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Gen</th>
          <th>Eval Acc</th>
          <th>Ablated</th>
          <th>Early 20%</th>
          <th>AUC</th>
          <th>Steps→Crit</th>
          <th>NMI</th>
          <th>Compat</th>
          <th>Anc. Sim</th>
          <th>Drift</th>
          <th>Archive</th>
        </tr>
      </thead>
      <tbody>
        ${gens
          .map(
            (g) => `
          <tr>
            <td class="mono">G${g.generation}</td>
            <td class="mono">${formatPct(g.evalAccuracy)}</td>
            <td class="mono">${formatPct(g.ablatedAccuracy)}</td>
            <td class="mono">${formatPct(g.earlyTrainingAccuracy)}</td>
            <td class="mono">${formatNum(g.learningEfficiencyAUC, 3)}</td>
            <td class="mono">${g.stepsToCriterion ?? '—'}</td>
            <td class="mono">${formatNum(g.normalizedMutualInformation, 3)}</td>
            <td class="mono">${formatPct(g.compatibilityWithPrev)}</td>
            <td class="mono">${formatNum(g.ancestralSimilarityPrev, 3)}</td>
            <td class="mono">${formatNum(g.semanticDriftStep, 3)}</td>
            <td class="mono">${g.archiveRecordCount}</td>
          </tr>
        `,
          )
          .join('')}
      </tbody>
    </table>
  `;
}

function redrawVisibleCharts(): void {
  if (activeView === 'experiment' && activeSubtab === 'results') {
    renderExperimentResultsSubtab();
  }
}

// ==========================================================================
// Results Library View
// ==========================================================================

function renderResultsLibraryView(): void {
  const entries = resultsStore.list();

  if (entries.length === 0) {
    els.viewResults.innerHTML = `
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <h2 class="page-title">Results Library</h2>
            <p class="page-subtitle">Completed single runs and locked multi-trial comparisons appear here automatically for inspection, comparison, and JSON/CSV export.</p>
          </div>
        </div>
        <div class="surface-block">
          <div class="empty-state">
            No completed experiments recorded yet. Run the introductory demo or any guided experiment to populate the library.
          </div>
        </div>
      </div>
    `;
    return;
  }

  const comparedEntries = compareResultIds
    .map((id) => resultsStore.getById(id))
    .filter((e): e is SavedResultEntry => Boolean(e));

  const comparisonHtml =
    comparedEntries.length >= 2
      ? `
      <div class="surface-block" style="margin-bottom: 18px;">
        <div class="block-head" style="display:flex;justify-content:space-between;align-items:center;">
          <span>Side-by-side comparison (${comparedEntries.length} selected)</span>
          <button type="button" class="btn-ghost btn-sm" id="btn-clear-compare">Clear comparison</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Experiment</th>
                <th>Type</th>
                <th>Condition</th>
                <th>Seed</th>
                <th>States/Sym</th>
                <th>Final Acc</th>
                <th>Ablated</th>
                <th>NMI</th>
                <th>Drift</th>
              </tr>
            </thead>
            <tbody>
              ${comparedEntries
                .map((e) => {
                  const last = e.generations[e.generations.length - 1];
                  const firstAgg = e.suiteResult?.aggregates[0];
                  return `
                    <tr>
                      <td>${e.experimentName}</td>
                      <td>${e.kind === 'locked_suite' ? `Suite (${e.suiteResult?.trials.length ?? 0} trials)` : 'Single run'}</td>
                      <td>${e.kind === 'locked_suite' ? `${e.suiteResult?.aggregates.length ?? 0} conditions` : CONDITION_SHORT_LABELS[e.config.condition]}</td>
                      <td class="mono">${e.config.seed}</td>
                      <td class="mono">${e.config.numStates}/${e.config.numSymbols}</td>
                      <td class="mono">${last ? formatPct(last.evalAccuracy) : firstAgg ? formatPct(firstAgg.finalEvalAccuracyMean) : '—'}</td>
                      <td class="mono">${last ? formatPct(last.ablatedAccuracy) : firstAgg ? formatPct(firstAgg.finalAblatedAccuracyMean) : '—'}</td>
                      <td class="mono">${last ? formatNum(last.normalizedMutualInformation, 2) : firstAgg ? formatNum(firstAgg.finalNMIMean, 2) : '—'}</td>
                      <td class="mono">${last ? formatNum(last.semanticDriftStep, 2) : '—'}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
        <p class="muted-note" style="margin-top:8px;">
          Note: Direct comparisons are most interpretable between runs sharing the same state/symbol cardinality and training budget. Individual runs (N = 1) do not establish statistical significance.
        </p>
      </div>
    `
      : '';

  const listHtml = entries
    .map((entry) => {
      const last = entry.generations[entry.generations.length - 1];
      const dateStr = new Date(entry.executedAtIso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const isSelected = selectedResultId === entry.id;
      const isCompared = compareResultIds.includes(entry.id);

      const summaryMetricHtml =
        entry.kind === 'locked_suite' && entry.suiteResult
          ? `<span><strong>${entry.suiteResult.trials.length}</strong> trials</span>
             <span><strong>${entry.suiteResult.aggregates.length}</strong> conditions</span>
             <span>Paired: <strong>${entry.suiteResult.suiteConfig.pairedSeeds ? 'Yes' : 'No'}</strong></span>`
          : `<span>Acc: <strong class="mono">${last ? formatPct(last.evalAccuracy) : '—'}</strong></span>
             <span>Ablated: <strong class="mono">${last ? formatPct(last.ablatedAccuracy) : '—'}</strong></span>
             <span>NMI: <strong class="mono">${last ? formatNum(last.normalizedMutualInformation, 2) : '—'}</strong></span>`;

      return `
        <article class="result-entry ${isSelected ? 'selected' : ''}" data-result-id="${entry.id}">
          <div>
            <div class="result-entry-title">${entry.experimentName}</div>
            <div class="result-entry-meta">
              ${dateStr} · Seed <span class="mono">${entry.config.seed}</span> ·
              ${entry.kind === 'locked_suite' ? 'Locked multi-trial suite' : CONDITION_LABELS[entry.config.condition]}
            </div>
          </div>
          <div class="result-entry-metrics">${summaryMetricHtml}</div>
          <div class="result-entry-actions">
            <label class="check-row" title="Select to compare">
              <input type="checkbox" class="compare-check" data-compare-id="${entry.id}" ${isCompared ? 'checked' : ''} />
              Compare
            </label>
            <button type="button" class="btn-secondary btn-sm" data-open-result="${entry.id}">Inspect</button>
            <button type="button" class="btn-ghost btn-sm" data-export-json="${entry.id}">JSON</button>
            <button type="button" class="btn-ghost btn-sm" data-export-csv="${entry.id}">CSV</button>
          </div>
        </article>
      `;
    })
    .join('');

  els.viewResults.innerHTML = `
    <div class="page-wrap">
      <div class="page-header">
        <div>
          <h2 class="page-title">Results Library</h2>
          <p class="page-subtitle">Reopen saved runs, compare compatible experiments side by side, or export reproducible JSON and CSV bundles.</p>
        </div>
      </div>
      ${comparisonHtml}
      <div class="results-list">${listHtml}</div>
    </div>
  `;

  els.viewResults.querySelector('#btn-clear-compare')?.addEventListener('click', () => {
    compareResultIds = [];
    renderResultsLibraryView();
  });

  els.viewResults.querySelectorAll<HTMLInputElement>('.compare-check').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = chk.dataset.compareId!;
      if (chk.checked) {
        if (!compareResultIds.includes(id)) compareResultIds.push(id);
      } else {
        compareResultIds = compareResultIds.filter((x) => x !== id);
      }
      renderResultsLibraryView();
    });
  });

  els.viewResults.querySelectorAll<HTMLButtonElement>('[data-open-result]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedResultId = btn.dataset.openResult!;
      renderResultsLibraryView();
      layout.ensureRightOpen();
      renderInspector(true);
    });
  });

  els.viewResults.querySelectorAll<HTMLButtonElement>('[data-export-json]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = resultsStore.getById(btn.dataset.exportJson!);
      if (!entry) return;
      const bundle = resultsStore.buildExportBundle(entry);
      triggerDownload(
        `palimpsest_${entry.presetId}_s${entry.config.seed}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json',
      );
    });
  });

  els.viewResults.querySelectorAll<HTMLButtonElement>('[data-export-csv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = resultsStore.getById(btn.dataset.exportCsv!);
      if (!entry) return;
      triggerDownload(
        `palimpsest_${entry.presetId}_s${entry.config.seed}.csv`,
        resultsStore.exportCSV(entry),
        'text/csv;charset=utf-8',
      );
    });
  });
}

// ==========================================================================
// Scientific Self-Tests View
// ==========================================================================

function renderSelfTestsView(): void {
  const passed = selfTestResults.filter((r) => r.status === 'pass').length;
  const failed = selfTestResults.filter((r) => r.status === 'fail').length;
  const ran = passed + failed;

  const summaryLine = isSelfTestsRunning
    ? `Executing genuine engine verification checks (${ran}/${selfTestResults.length})…`
    : ran === 0
      ? 'No self-tests have been executed in this session yet.'
      : `Executed ${ran} checks: ${passed} passed, ${failed} failed.`;

  els.viewSelftests.innerHTML = `
    <div class="page-wrap">
      <div class="page-header">
        <div>
          <h2 class="page-title">Scientific Self-Tests</h2>
          <p class="page-subtitle">
            Execute genuine in-browser engine checks verifying determinism, memory resets, channel isolation,
            archive transformations, metric formulas, and export integrity.
          </p>
        </div>
        <button type="button" class="btn-primary" id="btn-run-selftests" ${isSelfTestsRunning ? 'disabled' : ''}>
          ${icon('shield', 15)} ${isSelfTestsRunning ? 'Running checks…' : 'Run all self-tests'}
        </button>
      </div>

      <div class="notice-box">
        <strong>Software verification vs. scientific hypotheses:</strong>
        Passing these checks establishes evidence that the simulation implementation obeys its documented
        invariants (determinism, reset, isolation, and math accuracy). It does <em>not</em> establish the
        truth of any scientific hypothesis about informational inheritance.
        <div style="margin-top:6px;color:var(--text-primary);">${summaryLine}</div>
      </div>

      <div class="selftest-list">
        ${selfTestResults
          .map(
            (r) => `
          <article class="selftest-row">
            <div class="selftest-top">
              <div class="selftest-name">${r.name}</div>
              <div class="selftest-meta">
                ${r.durationMs !== null ? `<span class="mono muted-note">${r.durationMs.toFixed(1)} ms</span>` : ''}
                <span class="status-pill ${r.status}">
                  ${r.status === 'pass' ? icon('check', 12) : r.status === 'fail' ? icon('alert', 12) : icon('circle', 12)}
                  ${r.status === 'not_run' ? 'Not run' : r.status === 'pass' ? 'Pass' : 'Fail'}
                </span>
              </div>
            </div>
            <div class="selftest-grid">
              <div>
                <div class="selftest-col-label">What it verifies</div>
                <div class="selftest-col-text">${r.verifies}</div>
              </div>
              <div>
                <div class="selftest-col-label">Expected behavior</div>
                <div class="selftest-col-text">${r.expected}</div>
              </div>
              <div>
                <div class="selftest-col-label">Observed behavior</div>
                <div class="selftest-col-text">${r.observed}</div>
              </div>
            </div>
          </article>
        `,
          )
          .join('')}
      </div>
    </div>
  `;

  els.viewSelftests.querySelector('#btn-run-selftests')?.addEventListener('click', () => {
    if (isSelfTestsRunning) return;
    isSelfTestsRunning = true;
    selfTestResults = SELF_TEST_DEFINITIONS.map((d) => ({
      ...d,
      status: 'not_run',
      observed: 'Queued…',
      durationMs: null,
    }));
    renderSelfTestsView();
    renderInspector(true);
    sendToWorker({ type: 'RUN_SELF_TESTS' });
  });
}

// ==========================================================================
// Integrated Help View
// ==========================================================================

function renderHelpView(): void {
  if (els.viewHelp.dataset.rendered === 'true') return;
  els.viewHelp.dataset.rendered = 'true';

  els.viewHelp.innerHTML = `
    <div class="help-layout">
      <nav class="help-toc" aria-label="Help sections">
        ${HELP_SECTIONS.map(
          (s) => `<a class="help-toc-link" href="#help-${s.id}">${s.title}</a>`,
        ).join('')}
      </nav>
      <div class="help-article">
        <div>
          <h2 class="page-title">PALIMPSEST Documentation</h2>
          <p class="page-subtitle">Plain-language guide to the laboratory, experimental controls, metrics, and scientific limitations (v${SOFTWARE_VERSION}).</p>
        </div>
        ${HELP_SECTIONS.map(
          (s) => `
          <section class="help-section" id="help-${s.id}">
            <h3>${s.title}</h3>
            ${s.html}
          </section>
        `,
        ).join('')}
      </div>
    </div>
  `;
}

// ==========================================================================
// Contextual Right Inspector (Photoshop Properties style)
// ==========================================================================

function computeInspectorKey(): string {
  if (activeView === 'home') return 'home';
  if (activeView === 'experiments') return 'experiments';
  if (activeView === 'help') return 'help';
  if (activeView === 'selftests') return `selftests:${isSelfTestsRunning}:${selfTestResults.filter((r) => r.status === 'pass').length}`;
  if (activeView === 'results') return `results:${selectedResultId ?? 'none'}:${resultsStore.list().length}`;

  // Active experiment workspace
  if (currentSelection?.kind === 'agent') return `agent:${currentSelection.id}:${currentSnapshot?.generation ?? 0}`;
  if (currentSelection?.kind === 'archive') return `archive:${currentSnapshot?.generation ?? 0}:${currentSnapshot?.activeArchiveSummary.retainedRecordCount ?? 0}`;
  if (!currentSnapshot || (currentSnapshot.globalStep === 0 && !isPlaying && !isSuiteRunning)) {
    return `exp_pre:${activePreset.id}:${activeConfig.mode}:${activeConfig.condition}`;
  }
  if (currentSnapshot.isComplete && !isSuiteRunning) {
    return `exp_done:${activePreset.id}:${currentSnapshot.globalStep}:${Boolean(currentSuiteResult)}`;
  }
  return `exp_run:${activePreset.id}:${isSuiteRunning}`;
}

function updateLiveInspectorFields(): void {
  if (!currentSnapshot || !showLiveInspectorUpdates) return;
  const snap = currentSnapshot;
  const total = computeTotalPlannedSteps(snap.config);
  const recent = snap.liveLearningCurve[snap.liveLearningCurve.length - 1];
  const latestGen = snap.completedGenerations[snap.completedGenerations.length - 1];

  const setTxt = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setTxt('insp-live-gen', `${Math.min(snap.generation + 1, snap.config.generations)} / ${snap.config.generations}`);
  setTxt('insp-live-progress', `${snap.globalStep} / ${total}`);
  setTxt(
    'insp-live-acc',
    latestGen
      ? `${(latestGen.evalAccuracy * 100).toFixed(1)}% (eval)`
      : recent
        ? `${(recent.rollingAccuracy * 100).toFixed(1)}% (rolling)`
        : 'Measuring…',
  );
  setTxt('insp-live-chance', `${(100 / snap.config.numStates).toFixed(1)}%`);
  setTxt(
    'insp-live-status',
    isSuiteRunning
      ? suiteProgressText || 'Running locked suite…'
      : isPlaying
        ? `Running · ${snap.phase.replace('_', ' ')}`
        : snap.isComplete
          ? 'Completed'
          : `Paused · ${snap.phase.replace('_', ' ')}`,
  );

  // If inspecting a specific agent while running, refresh its live metrics smoothly
  if (currentSelection?.kind === 'agent') {
    const selectedId = currentSelection.id;
    const agent = snap.agents.find((a) => a.id === selectedId);
    if (agent) {
      els.inspectorBody.innerHTML = renderAgentInspectorHTML(agent, snap.agents);
      els.inspectorBody
        .querySelector<HTMLSelectElement>('#agent-inspector-select')
        ?.addEventListener('change', (e) => {
          const val = (e.target as HTMLSelectElement).value;
          currentSelection = { kind: 'agent', id: val };
          viewport.setSelection(currentSelection);
          renderInspector(true);
        });
    }
  }
}

function renderInspector(forceRebuild = false): void {
  const key = computeInspectorKey();
  if (!forceRebuild && key === currentInspectorKey) {
    updateLiveInspectorFields();
    return;
  }
  currentInspectorKey = key;
  els.btnClearSelection.hidden = currentSelection === null;

  // 1. Home Inspector
  if (activeView === 'home') {
    els.inspectorKicker.textContent = 'Laboratory Overview';
    els.inspectorTitle.textContent = 'About PALIMPSEST';
    els.inspectorBody.innerHTML = `
      <div class="inspector-subsection">
        <div class="subsection-title">Scientific objective</div>
        <p class="inspector-copy">
          Investigate whether newly initialized, memory-reset agents develop different communication
          conventions after observing interaction archives left by earlier populations.
        </p>
      </div>
      <div class="inspector-subsection">
        <div class="subsection-title">Open-ended outcomes</div>
        <p class="inspector-copy">
          PALIMPSEST supports positive, negative, and inconclusive outcomes. It makes no assumption
          that informational inheritance improves coordination.
        </p>
      </div>
      <div class="inspector-subsection">
        <div class="subsection-title">How to begin</div>
        <p class="inspector-copy">
          Click <strong>Run the introductory demo</strong> to watch two senders and two receivers
          attempt to establish a shared code from scratch, or open any experiment from the Library.
        </p>
      </div>
      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Engine version</span><span class="prop-v mono">v${SOFTWARE_VERSION}</span></div>
        <div class="prop-item"><span class="prop-k">Determinism</span><span class="prop-v">Seeded PRNG</span></div>
        <div class="prop-item"><span class="prop-k">Conditions</span><span class="prop-v mono">6 protocols</span></div>
        <div class="prop-item"><span class="prop-k">Self-tests</span><span class="prop-v mono">${SELF_TEST_DEFINITIONS.length} checks</span></div>
      </div>
    `;
    return;
  }

  // 2. Experiments Catalog Inspector
  if (activeView === 'experiments') {
    els.inspectorKicker.textContent = 'Experiment Library';
    els.inspectorTitle.textContent = 'Selecting a Protocol';
    els.inspectorBody.innerHTML = `
      <p class="inspector-copy">
        Choose one of the four guided experiments to explore a specific research question immediately,
        or select <strong>Custom Laboratory</strong> to configure all six inheritance conditions,
        random seeds, and paired multi-trial suites.
      </p>
      <div class="inspector-subsection">
        <div class="subsection-title">Recommended sequence</div>
        <ol class="compact-log">
          <li>First Contact — emergence above chance</li>
          <li>Radio Silence — ablation control</li>
          <li>Ancestral Memory — authentic archive vs. reset</li>
          <li>Shattered Archives — erasure &amp; scrambling</li>
          <li>Custom Laboratory — full researcher controls</li>
        </ol>
      </div>
    `;
    return;
  }

  // 3. Help Inspector
  if (activeView === 'help') {
    els.inspectorKicker.textContent = 'Documentation';
    els.inspectorTitle.textContent = 'Quick Shortcuts';
    els.inspectorBody.innerHTML = `
      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Play / Pause</span><span class="prop-v mono">Space</span></div>
        <div class="prop-item"><span class="prop-k">Close / Deselect</span><span class="prop-v mono">Esc</span></div>
        <div class="prop-item"><span class="prop-k">Navigate</span><span class="prop-v mono">Tab</span></div>
        <div class="prop-item"><span class="prop-k">Resize panels</span><span class="prop-v">Drag edge</span></div>
      </div>
      <div class="inspector-subsection">
        <div class="subsection-title">Standalone guide</div>
        <p class="inspector-copy">
          The same documentation is bundled in the project repository as <code>HELP.md</code>,
          alongside the full technical methodology in <code>README.md</code>.
        </p>
      </div>
    `;
    return;
  }

  // 4. Self-Tests Inspector
  if (activeView === 'selftests') {
    const passCount = selfTestResults.filter((r) => r.status === 'pass').length;
    const failCount = selfTestResults.filter((r) => r.status === 'fail').length;
    els.inspectorKicker.textContent = 'Verification';
    els.inspectorTitle.textContent = 'Self-Test Summary';
    els.inspectorBody.innerHTML = `
      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Total checks</span><span class="prop-v mono">${selfTestResults.length}</span></div>
        <div class="prop-item"><span class="prop-k">Passed</span><span class="prop-v mono" style="color:var(--status-ok);">${passCount}</span></div>
        <div class="prop-item"><span class="prop-k">Failed</span><span class="prop-v mono" style="color:${failCount > 0 ? 'var(--status-err)' : 'var(--text-primary)'};">${failCount}</span></div>
        <div class="prop-item"><span class="prop-k">Execution</span><span class="prop-v">Web Worker</span></div>
      </div>
      <p class="inspector-copy">
        These browser routines share verification logic directly with the Vitest test suite in
        <code>src/engine/selfTests.ts</code> and run genuine engine calculations.
      </p>
      <p class="muted-note">
        Passing software verification confirms implementation invariants only; it does not prove
        scientific hypotheses.
      </p>
    `;
    return;
  }

  // 5. Results Library Inspector
  if (activeView === 'results') {
    const entry = selectedResultId
      ? resultsStore.getById(selectedResultId)
      : resultsStore.list()[0];
    if (!entry) {
      els.inspectorKicker.textContent = 'Results';
      els.inspectorTitle.textContent = 'No Selection';
      els.inspectorBody.innerHTML =
        '<p class="inspector-copy">Run an experiment to completion to inspect detailed findings and export data.</p>';
      return;
    }
    renderCompletedResultInspector(entry);
    return;
  }

  // 6. Active Experiment — Agent Selected
  if (currentSelection?.kind === 'agent' && currentSnapshot) {
    const selectedId = currentSelection.id;
    const agent =
      currentSnapshot.agents.find((a) => a.id === selectedId) ??
      currentSnapshot.agents[0];
    if (agent) {
      els.inspectorKicker.textContent = 'Selected Agent';
      els.inspectorTitle.textContent = `${agent.id} (${agent.role === 'sender' ? 'Sender' : 'Receiver'})`;
      els.inspectorBody.innerHTML = renderAgentInspectorHTML(agent, currentSnapshot.agents);
      els.inspectorBody
        .querySelector<HTMLSelectElement>('#agent-inspector-select')
        ?.addEventListener('change', (e) => {
          const val = (e.target as HTMLSelectElement).value;
          currentSelection = { kind: 'agent', id: val };
          viewport.setSelection(currentSelection);
          renderInspector(true);
        });
      return;
    }
  }

  // 7. Active Experiment — Archive Rack Selected
  if (currentSelection?.kind === 'archive' && currentSnapshot) {
    els.inspectorKicker.textContent = 'Selected Structure';
    els.inspectorTitle.textContent = 'Historical Archive';
    els.inspectorBody.innerHTML = renderArchiveInspectorHTML(currentSnapshot);
    return;
  }

  // 8. Active Experiment — Completed Results
  if (currentSnapshot && currentSnapshot.isComplete && !isSuiteRunning) {
    renderActiveCompletedInspector(currentSnapshot);
    return;
  }

  // 9. Active Experiment — Running / Paused mid-run
  if (currentSnapshot && (currentSnapshot.globalStep > 0 || isPlaying || isSuiteRunning)) {
    renderRunningExperimentInspector(currentSnapshot);
    return;
  }

  // 10. Active Experiment — Pre-execution (Configuration & Research Framing)
  renderPreRunExperimentInspector();
}

function renderPreRunExperimentInspector(): void {
  const p = activePreset;
  const cfg = activeConfig;
  const isCustom = p.id === 'custom_lab';
  const locked = cfg.mode === 'locked_experiment';

  els.inspectorKicker.textContent = p.code;
  els.inspectorTitle.textContent = p.title;

  const conditionOptions = ALL_CONDITIONS.map(
    (c) => `<option value="${c}" ${c === cfg.condition ? 'selected' : ''}>${CONDITION_LABELS[c]}</option>`,
  ).join('');

  const suiteBlock = p.comparisonSuite
    ? `
      <div class="inspector-subsection">
        <div class="subsection-title">Controlled comparison</div>
        <p class="muted-note">${p.comparisonSuite.description}</p>
        <button type="button" class="btn-secondary full-width" id="btn-insp-run-suite" ${isSuiteRunning ? 'disabled' : ''}>
          ${icon('compare', 14)} ${p.comparisonSuite.buttonLabel}
        </button>
      </div>
    `
    : '';

  els.inspectorBody.innerHTML = `
    <div class="inspector-subsection">
      <div class="subsection-title">Research question</div>
      <blockquote class="inspector-quote">${p.researchQuestion}</blockquote>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Experimental objective</div>
      <p class="inspector-copy">${p.objective}</p>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">What to look for</div>
      <p class="inspector-copy">${p.expectedObservations}</p>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Basic configuration</div>
      <div class="field-grid-2">
        <div class="inspector-field">
          <label class="field-label" for="insp-seed">Random seed</label>
          <input id="insp-seed" type="number" class="ui-input mono" value="${cfg.seed}" />
        </div>
        <div class="inspector-field">
          <label class="field-label" for="insp-gens">Generations</label>
          <input id="insp-gens" type="number" class="ui-input mono" min="1" max="20" value="${cfg.generations}" />
        </div>
      </div>
      <div class="inspector-field" style="margin-top:6px;">
        <label class="field-label" for="insp-condition">Condition</label>
        <select id="insp-condition" class="ui-select">${conditionOptions}</select>
      </div>
      <p class="muted-note">${CONDITION_DESCRIPTIONS[cfg.condition]}</p>
    </div>

    ${suiteBlock}

    <details class="inspector-collapse" ${isCustom ? 'open' : ''}>
      <summary>Advanced configuration</summary>
      <div class="collapse-body">
        <div class="inspector-field">
          <label class="field-label" for="insp-mode">Protocol mode</label>
          <select id="insp-mode" class="ui-select">
            <option value="sandbox" ${!locked ? 'selected' : ''}>Exploratory Sandbox (interventions allowed)</option>
            <option value="locked_experiment" ${locked ? 'selected' : ''}>Locked Experiment (reproducible protocol)</option>
          </select>
        </div>

        <div class="field-grid-2">
          <div class="inspector-field">
            <label class="field-label" for="insp-arch">Policy architecture</label>
            <select id="insp-arch" class="ui-select">
              <option value="tabular_q" ${cfg.agentArchitecture === 'tabular_q' ? 'selected' : ''}>Tabular Q-learning</option>
              <option value="fixed_optimal_policy" ${cfg.agentArchitecture === 'fixed_optimal_policy' ? 'selected' : ''}>Fixed Optimal (+Ctrl)</option>
            </select>
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-states">States |S|</label>
            <input id="insp-states" type="number" class="ui-input mono" min="2" max="8" value="${cfg.numStates}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-symbols">Symbols |M|</label>
            <input id="insp-symbols" type="number" class="ui-input mono" min="2" max="8" value="${cfg.numSymbols}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-senders">Senders</label>
            <input id="insp-senders" type="number" class="ui-input mono" min="1" max="12" value="${cfg.numSenders}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-receivers">Receivers</label>
            <input id="insp-receivers" type="number" class="ui-input mono" min="1" max="12" value="${cfg.numReceivers}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-train">Train steps/gen</label>
            <input id="insp-train" type="number" class="ui-input mono" min="50" max="10000" step="50" value="${cfg.trainingStepsPerGen}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-eval">Frozen eval steps</label>
            <input id="insp-eval" type="number" class="ui-input mono" min="50" max="4000" step="50" value="${cfg.evaluationStepsPerGen}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-arch-cap">Archive records</label>
            <input id="insp-arch-cap" type="number" class="ui-input mono" min="10" max="4000" step="20" value="${cfg.archiveCapacity}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-arch-exp">Archive exposure</label>
            <input id="insp-arch-exp" type="number" class="ui-input mono" min="0" max="4000" step="20" value="${cfg.archiveExposureSteps}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-del">Deletion fraction</label>
            <input id="insp-del" type="number" class="ui-input mono" min="0" max="1" step="0.05" value="${cfg.archiveDeletionFraction}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-lr">Learning rate α</label>
            <input id="insp-lr" type="number" class="ui-input mono" min="0.01" max="1" step="0.02" value="${cfg.learningRate}" />
          </div>
          <div class="inspector-field">
            <label class="field-label" for="insp-eps">Exploration ε</label>
            <input id="insp-eps" type="number" class="ui-input mono" min="0" max="1" step="0.02" value="${cfg.explorationRate}" />
          </div>
        </div>

        <div class="field-grid-2">
          <div class="inspector-field">
            <label class="field-label" for="insp-suite-trials">Suite trials/cond</label>
            <input id="insp-suite-trials" type="number" class="ui-input mono" min="1" max="25" value="${p.comparisonSuite?.trialsPerCondition ?? 3}" />
          </div>
          <div class="inspector-field" style="justify-content:flex-end;">
            <label class="check-row" for="insp-suite-paired">
              <input id="insp-suite-paired" type="checkbox" checked />
              Paired seeds
            </label>
          </div>
        </div>

        <div class="action-row">
          <button type="button" class="btn-primary btn-sm" id="btn-insp-apply">Apply changes</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-insp-verify">Verify replay</button>
        </div>
        ${replayBanner.state !== 'idle' ? `<div class="inline-status ${replayBanner.state === 'ok' ? 'ok' : replayBanner.state === 'err' ? 'err' : ''}">${replayBanner.text}</div>` : ''}
      </div>
    </details>
  `;

  const readInspectorConfig = (): SimulationConfig => {
    const valNum = (id: string, fallback: number) => {
      const el = els.inspectorBody.querySelector<HTMLInputElement>(`#${id}`);
      const n = el ? Number(el.value) : NaN;
      return Number.isFinite(n) ? n : fallback;
    };
    const valStr = (id: string, fallback: string) =>
      els.inspectorBody.querySelector<HTMLSelectElement>(`#${id}`)?.value ?? fallback;

    const lr = valNum('insp-lr', cfg.learningRate);
    return {
      ...cfg,
      seed: valNum('insp-seed', cfg.seed),
      generations: valNum('insp-gens', cfg.generations),
      condition: valStr('insp-condition', cfg.condition) as ExperimentalCondition,
      mode: valStr('insp-mode', cfg.mode) as ExperimentMode,
      agentArchitecture: valStr('insp-arch', cfg.agentArchitecture) as AgentArchitecture,
      numStates: valNum('insp-states', cfg.numStates),
      numSymbols: valNum('insp-symbols', cfg.numSymbols),
      numSenders: valNum('insp-senders', cfg.numSenders),
      numReceivers: valNum('insp-receivers', cfg.numReceivers),
      trainingStepsPerGen: valNum('insp-train', cfg.trainingStepsPerGen),
      evaluationStepsPerGen: valNum('insp-eval', cfg.evaluationStepsPerGen),
      archiveCapacity: valNum('insp-arch-cap', cfg.archiveCapacity),
      archiveExposureSteps: valNum('insp-arch-exp', cfg.archiveExposureSteps),
      archiveDeletionFraction: valNum('insp-del', cfg.archiveDeletionFraction),
      learningRate: lr,
      archiveLearningRate: lr,
      explorationRate: valNum('insp-eps', cfg.explorationRate),
    };
  };

  // Auto-apply basic controls smoothly
  ['insp-seed', 'insp-gens', 'insp-condition'].forEach((id) => {
    els.inspectorBody.querySelector(`#${id}`)?.addEventListener('change', () => {
      activeConfig = readInspectorConfig();
      sendToWorker({ type: 'INIT', config: activeConfig });
      renderInspector(true);
    });
  });

  els.inspectorBody.querySelector('#btn-insp-apply')?.addEventListener('click', () => {
    activeConfig = readInspectorConfig();
    replayBanner = { state: 'idle', text: '' };
    sendToWorker({ type: 'INIT', config: activeConfig });
    renderInspector(true);
  });

  els.inspectorBody.querySelector('#btn-insp-verify')?.addEventListener('click', () => {
    activeConfig = readInspectorConfig();
    replayBanner = { state: 'running', text: 'Checking two independent replays…' };
    renderInspector(true);
    sendToWorker({ type: 'VERIFY_REPLAY', config: activeConfig });
  });

  els.inspectorBody.querySelector('#btn-insp-run-suite')?.addEventListener('click', () => {
    activeConfig = readInspectorConfig();
    const trials = Number(
      els.inspectorBody.querySelector<HTMLInputElement>('#insp-suite-trials')?.value ??
        p.comparisonSuite?.trialsPerCondition ??
        3,
    );
    const paired =
      els.inspectorBody.querySelector<HTMLInputElement>('#insp-suite-paired')?.checked ?? true;
    startComparisonSuite(trials, paired);
  });
}

function renderRunningExperimentInspector(snap: SimulationSnapshot): void {
  const locked = snap.config.mode === 'locked_experiment';
  els.inspectorKicker.textContent = isSuiteRunning ? 'Locked Suite' : 'Live Execution';
  els.inspectorTitle.textContent = activePreset.title;

  els.inspectorBody.innerHTML = `
    <div class="prop-grid">
      <div class="prop-item"><span class="prop-k">Generation</span><span class="prop-v mono" id="insp-live-gen">—</span></div>
      <div class="prop-item"><span class="prop-k">Interactions</span><span class="prop-v mono" id="insp-live-progress">—</span></div>
      <div class="prop-item"><span class="prop-k">Coordination</span><span class="prop-v mono" id="insp-live-acc">—</span></div>
      <div class="prop-item"><span class="prop-k">Chance baseline</span><span class="prop-v mono" id="insp-live-chance">—</span></div>
      <div class="prop-item prop-full"><span class="prop-k">Status</span><span class="prop-v" id="insp-live-status">—</span></div>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Inspect in viewport</div>
      <p class="muted-note">Click any sender, receiver, or the archive rack in the 3D workspace to inspect its live learned state.</p>
      <div class="action-row">
        <button type="button" class="btn-secondary btn-sm" id="btn-quick-agent">Inspect Agent 0</button>
        <button type="button" class="btn-secondary btn-sm" id="btn-quick-archive">Inspect Archive</button>
      </div>
    </div>

    ${
      !locked && !isSuiteRunning
        ? `
      <details class="inspector-collapse">
        <summary>Sandbox interventions</summary>
        <div class="collapse-body">
          <p class="muted-note">Exploratory perturbations recorded in intervention history.</p>
          <button type="button" class="btn-secondary btn-sm full-width" id="btn-sb-del">Delete 25% of archive</button>
          <button type="button" class="btn-secondary btn-sm full-width" id="btn-sb-scr">Scramble archive symbols</button>
          <button type="button" class="btn-danger btn-sm full-width" id="btn-sb-turn">Force generation turnover</button>
        </div>
      </details>
    `
        : ''
    }
  `;

  els.inspectorBody.querySelector('#btn-quick-agent')?.addEventListener('click', () => {
    const first = currentSnapshot?.agents[0];
    if (!first) return;
    currentSelection = { kind: 'agent', id: first.id };
    viewport.setSelection(currentSelection);
    renderInspector(true);
  });

  els.inspectorBody.querySelector('#btn-quick-archive')?.addEventListener('click', () => {
    currentSelection = { kind: 'archive' };
    viewport.setSelection(currentSelection);
    renderInspector(true);
  });

  els.inspectorBody.querySelector('#btn-sb-del')?.addEventListener('click', () => {
    sendToWorker({ type: 'INTERVENE_DELETE_ARCHIVE', fraction: 0.25 });
  });
  els.inspectorBody.querySelector('#btn-sb-scr')?.addEventListener('click', () => {
    sendToWorker({ type: 'INTERVENE_SCRAMBLE_ARCHIVE' });
  });
  els.inspectorBody.querySelector('#btn-sb-turn')?.addEventListener('click', () => {
    sendToWorker({ type: 'INTERVENE_FORCE_TURNOVER' });
  });

  updateLiveInspectorFields();
}

function renderActiveCompletedInspector(snap: SimulationSnapshot): void {
  const interp = interpretCompletedRun(activePreset, snap.completedGenerations);
  const last = snap.completedGenerations[snap.completedGenerations.length - 1];

  els.inspectorKicker.textContent = 'Completed Experiment';
  els.inspectorTitle.textContent = activePreset.title;

  els.inspectorBody.innerHTML = `
    <div class="inspector-subsection">
      <div class="subsection-title">Summary findings</div>
      <blockquote class="inspector-quote"><strong>${interp.headline}</strong><br/>${interp.summary}</blockquote>
    </div>

    <div class="prop-grid">
      <div class="prop-item"><span class="prop-k">Final accuracy</span><span class="prop-v mono">${last ? formatPct(last.evalAccuracy) : '—'}</span></div>
      <div class="prop-item"><span class="prop-k">Ablated</span><span class="prop-v mono">${last ? formatPct(last.ablatedAccuracy) : '—'}</span></div>
      <div class="prop-item"><span class="prop-k">Seed</span><span class="prop-v mono">${snap.config.seed}</span></div>
      <div class="prop-item"><span class="prop-k">Condition</span><span class="prop-v">${CONDITION_SHORT_LABELS[snap.config.condition]}</span></div>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Interpretation guidance</div>
      <p class="inspector-copy">${interp.guidance}</p>
    </div>

    <div class="inspector-subsection">
      <div class="subsection-title">Important limitations</div>
      <p class="muted-note">${interp.limitations}</p>
    </div>

    ${
      activePreset.comparisonSuite
        ? `
      <button type="button" class="btn-secondary full-width" id="btn-done-suite">
        ${icon('compare', 14)} ${activePreset.comparisonSuite.buttonLabel}
      </button>
    `
        : ''
    }

    <div class="inspector-subsection">
      <div class="subsection-title">Export reproducible data</div>
      <div class="action-row">
        <button type="button" class="btn-primary btn-sm" id="btn-done-json">${icon('download', 13)} JSON</button>
        <button type="button" class="btn-secondary btn-sm" id="btn-done-csv">${icon('download', 13)} CSV</button>
      </div>
    </div>

    <details class="inspector-collapse">
      <summary>Experimental configuration</summary>
      <div class="collapse-body">
        <div class="prop-grid">
          <div class="prop-item"><span class="prop-k">States / Sym</span><span class="prop-v mono">${snap.config.numStates} / ${snap.config.numSymbols}</span></div>
          <div class="prop-item"><span class="prop-k">Senders / Recv</span><span class="prop-v mono">${snap.config.numSenders} / ${snap.config.numReceivers}</span></div>
          <div class="prop-item"><span class="prop-k">Train / Eval</span><span class="prop-v mono">${snap.config.trainingStepsPerGen} / ${snap.config.evaluationStepsPerGen}</span></div>
          <div class="prop-item"><span class="prop-k">α / ε</span><span class="prop-v mono">${snap.config.learningRate} / ${snap.config.explorationRate}</span></div>
        </div>
        <button type="button" class="btn-secondary btn-sm full-width" id="btn-done-verify">Verify deterministic replay</button>
        ${replayBanner.state !== 'idle' ? `<div class="inline-status ${replayBanner.state === 'ok' ? 'ok' : replayBanner.state === 'err' ? 'err' : ''}">${replayBanner.text}</div>` : ''}
      </div>
    </details>
  `;

  els.inspectorBody.querySelector('#btn-done-json')?.addEventListener('click', () => {
    sendToWorker({ type: 'REQUEST_EXPORT', format: 'json' });
  });
  els.inspectorBody.querySelector('#btn-done-csv')?.addEventListener('click', () => {
    sendToWorker({ type: 'REQUEST_EXPORT', format: 'csv' });
  });
  els.inspectorBody.querySelector('#btn-done-verify')?.addEventListener('click', () => {
    replayBanner = { state: 'running', text: 'Checking deterministic replay…' };
    renderInspector(true);
    sendToWorker({ type: 'VERIFY_REPLAY', config: snap.config });
  });
  els.inspectorBody.querySelector('#btn-done-suite')?.addEventListener('click', () => {
    startComparisonSuite(activePreset.comparisonSuite?.trialsPerCondition ?? 3, true);
  });
}

function renderCompletedResultInspector(entry: SavedResultEntry): void {
  const preset = getPresetById(entry.presetId);
  els.inspectorKicker.textContent =
    entry.kind === 'locked_suite' ? 'Locked Suite Result' : 'Saved Run';
  els.inspectorTitle.textContent = entry.experimentName;

  if (entry.kind === 'locked_suite' && entry.suiteResult) {
    const sr = entry.suiteResult;
    els.inspectorBody.innerHTML = `
      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Base seed</span><span class="prop-v mono">${sr.suiteConfig.baseSeed}</span></div>
        <div class="prop-item"><span class="prop-k">Total trials</span><span class="prop-v mono">${sr.trials.length}</span></div>
        <div class="prop-item"><span class="prop-k">Conditions</span><span class="prop-v mono">${sr.aggregates.length}</span></div>
        <div class="prop-item"><span class="prop-k">Paired seeds</span><span class="prop-v">${sr.suiteConfig.pairedSeeds ? 'Yes' : 'No'}</span></div>
      </div>
      <div class="inspector-subsection">
        <div class="subsection-title">Statistical summary</div>
        <p class="inspector-copy">
          Reports sample Mean ± 1 SD across ${sr.suiteConfig.trialsPerCondition} independent trials per condition.
          Use the CSV export for formal external hypothesis testing.
        </p>
      </div>
      <div class="action-row">
        <button type="button" class="btn-primary btn-sm" id="btn-saved-reopen">Reopen in workspace</button>
      </div>
      <div class="action-row">
        <button type="button" class="btn-secondary btn-sm" id="btn-saved-json">${icon('download', 13)} JSON</button>
        <button type="button" class="btn-secondary btn-sm" id="btn-saved-csv">${icon('download', 13)} CSV</button>
      </div>
    `;
  } else {
    const interp = interpretCompletedRun(preset, entry.generations);
    els.inspectorBody.innerHTML = `
      <div class="inspector-subsection">
        <div class="subsection-title">Summary findings</div>
        <blockquote class="inspector-quote"><strong>${interp.headline}</strong><br/>${interp.summary}</blockquote>
      </div>
      <div class="inspector-subsection">
        <div class="subsection-title">Interpretation &amp; limitations</div>
        <p class="inspector-copy">${interp.guidance}</p>
        <p class="muted-note">${interp.limitations}</p>
      </div>
      <div class="action-row">
        <button type="button" class="btn-primary btn-sm" id="btn-saved-reopen">Reopen configuration</button>
      </div>
      <div class="action-row">
        <button type="button" class="btn-secondary btn-sm" id="btn-saved-json">${icon('download', 13)} JSON</button>
        <button type="button" class="btn-secondary btn-sm" id="btn-saved-csv">${icon('download', 13)} CSV</button>
      </div>
    `;
  }

  els.inspectorBody.querySelector('#btn-saved-reopen')?.addEventListener('click', () => {
    activePreset = preset;
    activeConfig = { ...entry.config };
    currentSuiteResult = entry.suiteResult;
    sendToWorker({ type: 'INIT', config: activeConfig });
    setExperimentSubtab(entry.suiteResult ? 'results' : 'simulation');
    navigateToView('experiment');
  });

  els.inspectorBody.querySelector('#btn-saved-json')?.addEventListener('click', () => {
    const bundle = resultsStore.buildExportBundle(entry);
    triggerDownload(
      `palimpsest_${entry.presetId}_s${entry.config.seed}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json',
    );
  });

  els.inspectorBody.querySelector('#btn-saved-csv')?.addEventListener('click', () => {
    triggerDownload(
      `palimpsest_${entry.presetId}_s${entry.config.seed}.csv`,
      resultsStore.exportCSV(entry),
      'text/csv;charset=utf-8',
    );
  });
}

function startComparisonSuite(trials: number, pairedSeeds: boolean): void {
  if (isSuiteRunning) return;
  isSuiteRunning = true;
  suiteProgressText = 'Starting paired multi-trial suite…';
  const suiteCfg = buildPresetSuiteConfig(activePreset, activeConfig, trials, undefined, pairedSeeds);
  renderInspector(true);
  sendToWorker({ type: 'RUN_SUITE', suiteConfig: suiteCfg });
}

// ==========================================================================
// Bottom Transport Bar (Spotify-style, strictly read-only progress)
// ==========================================================================

function updateTransportBar(): void {
  const snap = currentSnapshot;
  els.transportExpName.textContent = activePreset.title;

  if (!snap) {
    els.transportExpSub.textContent = 'Initializing…';
    return;
  }

  const total = computeTotalPlannedSteps(snap.config);
  const clampedStep = Math.min(snap.globalStep, total);
  const pct = total > 0 ? Math.min(100, Math.round((clampedStep / total) * 100)) : 0;

  els.transportExpSub.textContent = isSuiteRunning
    ? suiteProgressText || 'Running locked suite…'
    : `${CONDITION_SHORT_LABELS[snap.config.condition]} · Gen ${Math.min(snap.generation + 1, snap.config.generations)}/${snap.config.generations} · Seed ${snap.config.seed}`;

  els.transportStepCurr.textContent = String(snap.globalStep);
  els.transportStepTotal.textContent = String(total);
  els.transportProgressFill.style.width = `${pct}%`;
  els.transportProgressBar.setAttribute('aria-valuenow', String(pct));

  els.btnTransportPlay.innerHTML = icon(isPlaying ? 'pause' : 'play', 16);
  els.btnTransportPlay.setAttribute(
    'aria-label',
    isPlaying ? 'Pause simulation' : 'Play simulation',
  );
  els.btnTransportPlay.disabled = isSuiteRunning;
  els.btnTransportStep.disabled = isSuiteRunning || snap.isComplete;
  els.btnTransportNextGen.disabled = isSuiteRunning || snap.isComplete;
  els.btnTransportRestart.disabled = isSuiteRunning;

  // Subbar live status pill
  const statusClass = snap.isComplete ? 'complete' : isPlaying ? 'running' : '';
  const statusLabel = snap.isComplete
    ? 'Complete'
    : isPlaying
      ? snap.phase.replace('_', ' ')
      : snap.globalStep === 0
        ? 'Ready'
        : 'Paused';
  els.expSubbarMeta.innerHTML = `
    <span><span class="status-dot ${statusClass}"></span>${statusLabel}</span>
    <span class="mono">Gen ${Math.min(snap.generation + 1, snap.config.generations)}/${snap.config.generations}</span>
  `;
}

// ==========================================================================
// Worker Message Handling
// ==========================================================================

worker.onmessage = (event: MessageEvent<WorkerToMainMessage>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'SNAPSHOT': {
      isPlaying = msg.isPlaying;
      currentSnapshot = msg.snapshot;
      viewport.applySnapshot(msg.snapshot);
      if (msg.visualEvents.length > 0) {
        viewport.enqueueVisualEvents(msg.visualEvents);
      }

      // Automatically record completed single run into Results Library once
      if (msg.snapshot.isComplete && msg.snapshot.completedGenerations.length > 0) {
        const runKey = `${activePreset.id}:${msg.snapshot.config.seed}:${msg.snapshot.config.condition}:${msg.snapshot.globalStep}`;
        if (runKey !== lastSavedRunKey) {
          lastSavedRunKey = runKey;
          resultsStore.save({
            id: `run_${Date.now()}_${msg.snapshot.config.seed}`,
            experimentName: activePreset.title,
            presetId: activePreset.id,
            executedAtIso: new Date().toISOString(),
            kind: 'single_run',
            config: msg.snapshot.config,
            generations: msg.snapshot.completedGenerations,
            genealogy: msg.snapshot.genealogy,
            interventions: msg.snapshot.interventions,
            finalAgents: msg.snapshot.agents,
            suiteResult: null,
          });
          renderLeftNavigation();
        }
      }

      updateTransportBar();
      renderDemoBanner();
      if (activeView === 'experiment') {
        if (activeSubtab === 'results') renderExperimentResultsSubtab();
        if (activeSubtab === 'communication') renderExperimentCommunicationSubtab();
        if (activeSubtab === 'genealogy') renderExperimentGenealogySubtab();
      }
      renderInspector(false);
      break;
    }

    case 'GENERATION_COMPLETED':
      inspectedGeneration = msg.metrics.generation;
      currentSnapshot = msg.snapshot;
      if (activeView === 'experiment' && activeSubtab === 'results') {
        renderExperimentResultsSubtab();
      }
      renderInspector(true);
      break;

    case 'SUITE_PROGRESS':
      suiteProgressText = `Trial ${msg.completedTrials}/${msg.totalTrials} · ${msg.label}`;
      updateTransportBar();
      updateLiveInspectorFields();
      break;

    case 'SUITE_COMPLETE':
      isSuiteRunning = false;
      currentSuiteResult = msg.result;
      suiteProgressText = '';
      resultsStore.save({
        id: `suite_${Date.now()}_${msg.result.suiteConfig.baseSeed}`,
        experimentName: `${activePreset.title} (Comparison Suite)`,
        presetId: activePreset.id,
        executedAtIso: new Date().toISOString(),
        kind: 'locked_suite',
        config: msg.result.suiteConfig.baseConfig,
        generations: [],
        genealogy: [],
        interventions: [],
        finalAgents: [],
        suiteResult: msg.result,
      });
      renderLeftNavigation();
      updateTransportBar();
      setExperimentSubtab('results');
      renderInspector(true);
      break;

    case 'REPLAY_VERIFIED':
      replayBanner = msg.identical
        ? {
            state: 'ok',
            text: `Replay verified: bit-for-bit identical across ${msg.generationsChecked} generation(s).`,
          }
        : {
            state: 'err',
            text: `Replay mismatch: ${msg.mismatchReason ?? 'Unknown divergence'}`,
          };
      renderInspector(true);
      break;

    case 'SELF_TEST_PROGRESS': {
      const idx = selfTestResults.findIndex((r) => r.id === msg.result.id);
      if (idx >= 0) selfTestResults[idx] = msg.result;
      if (activeView === 'selftests') renderSelfTestsView();
      renderLeftNavigation();
      renderInspector(true);
      break;
    }

    case 'SELF_TESTS_COMPLETE':
      isSelfTestsRunning = false;
      selfTestResults = msg.results;
      if (activeView === 'selftests') renderSelfTestsView();
      renderLeftNavigation();
      renderInspector(true);
      break;

    case 'EXPORT_READY':
      triggerDownload(
        msg.filename,
        msg.content,
        msg.format === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
      );
      break;

    case 'ERROR':
      isPlaying = false;
      isSuiteRunning = false;
      isSelfTestsRunning = false;
      replayBanner = { state: 'err', text: `Engine error: ${msg.message}` };
      updateTransportBar();
      renderInspector(true);
      break;
  }
};

// ==========================================================================
// Event Bindings & Keyboard Shortcuts
// ==========================================================================

els.btnToggleLeft.addEventListener('click', () => layout.toggleLeft());
els.btnToggleRight.addEventListener('click', () => layout.toggleRight());

els.brandHomeLink.addEventListener('click', (e) => {
  e.preventDefault();
  navigateToView('home');
});

els.btnTopHelp.addEventListener('click', () => navigateToView('help'));

els.btnTopSettings.addEventListener('click', () => {
  const opening = els.settingsPopover.hidden;
  els.settingsPopover.hidden = !opening;
  els.btnTopSettings.setAttribute('aria-expanded', String(opening));
});

els.btnCloseSettings.addEventListener('click', () => {
  els.settingsPopover.hidden = true;
  els.btnTopSettings.setAttribute('aria-expanded', 'false');
});

els.settingSignals.addEventListener('change', () => {
  viewport.setAnimationsEnabled(els.settingSignals.checked);
});

els.settingLiveInspector.addEventListener('change', () => {
  showLiveInspectorUpdates = els.settingLiveInspector.checked;
});

els.btnResetLayout.addEventListener('click', () => {
  layout.reset();
  els.settingsPopover.hidden = true;
  els.btnTopSettings.setAttribute('aria-expanded', 'false');
});

els.btnClearResults.addEventListener('click', () => {
  resultsStore.clear();
  selectedResultId = null;
  compareResultIds = [];
  renderLeftNavigation();
  if (activeView === 'results') renderResultsLibraryView();
  renderInspector(true);
  els.settingsPopover.hidden = true;
  els.btnTopSettings.setAttribute('aria-expanded', 'false');
});

els.btnClearSelection.addEventListener('click', () => {
  currentSelection = null;
  viewport.setSelection(null);
  renderInspector(true);
});

// Experiment subtabs
document.querySelectorAll<HTMLButtonElement>('.subtab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.subtab as ExperimentSubtab | undefined;
    if (tab) setExperimentSubtab(tab);
  });
});

// Viewport controls
els.btnVpReset.addEventListener('click', () => viewport.resetCamera());
els.btnVpFullscreen.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    els.viewportStage.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

// Bottom Transport Controls (Single consistent location)
els.btnTransportPlay.addEventListener('click', () => {
  if (isSuiteRunning) return;
  if (isPlaying) {
    sendToWorker({ type: 'PAUSE' });
  } else {
    if (currentSnapshot?.isComplete) {
      sendToWorker({ type: 'INIT', config: activeConfig });
    }
    const speed = Number(els.transportSpeed.value) as SimulationSpeed;
    sendToWorker({ type: 'PLAY', speed });
  }
});

els.btnTransportRestart.addEventListener('click', () => {
  if (isSuiteRunning) return;
  currentSelection = null;
  inspectedGeneration = null;
  viewport.setSelection(null);
  sendToWorker({ type: 'INIT', config: activeConfig });
  renderInspector(true);
});

els.btnTransportStep.addEventListener('click', () => {
  if (isSuiteRunning) return;
  sendToWorker({ type: 'STEP', count: 1 });
});

els.btnTransportNextGen.addEventListener('click', () => {
  if (isSuiteRunning) return;
  sendToWorker({ type: 'RUN_GENERATION' });
});

els.transportSpeed.addEventListener('change', () => {
  const speed = Number(els.transportSpeed.value) as SimulationSpeed;
  sendToWorker({ type: 'SET_SPEED', speed });
});

// Global Keyboard Shortcuts (Space: Play/Pause, Escape: Close menus / clear selection)
window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName ?? '').toLowerCase();
  const inForm = tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button';

  if (e.code === 'Space' && !inForm && activeView === 'experiment' && !isSuiteRunning) {
    e.preventDefault();
    els.btnTransportPlay.click();
  } else if (e.key === 'Escape') {
    if (!els.settingsPopover.hidden) {
      els.settingsPopover.hidden = true;
      els.btnTopSettings.setAttribute('aria-expanded', 'false');
    } else if (currentSelection !== null) {
      currentSelection = null;
      viewport.setSelection(null);
      renderInspector(true);
    } else {
      layout.closeMobileDrawers();
    }
  }
});

window.addEventListener('resize', () => {
  viewport.resize();
  redrawVisibleCharts();
});

// Initial boot: open directly to useful Welcome / Home experience
sendToWorker({ type: 'INIT', config: activeConfig });
navigateToView('home');
