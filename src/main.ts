import { renderDictionary } from './ui/dictionary.ts';
import { mountCulture } from './ui/culture.ts';
import { chartTables, researchNotes } from './ui/research.ts';
import { fields, keys } from './ui/configuration.ts';
import { changes, controls } from './ui/controlRegistry.ts';
import { accuracy, interaction } from './ui/interpretation.ts';
/**
 * PALIMPSEST — Desktop Scientific Studio Application Controller
 *
 * ARCHITECTURE & STATE OWNERSHIP:
 * - Lifecycle State Machine:
 *     uninitialized -> initializing -> ready <-> running <-> paused -> completed
 *     Any transport/runtime fault transitions to `error` with Restart recovery.
 * - Execution Transport (`SimulationTransport`):
 *     Runs `SimRuntime` inside an inline bundled IIFE Web Worker (`?worker&inline`)
 *     with pre-ready FIFO queuing and automatic 1,200 ms failover to an asynchronous
 *     main-thread `SimRuntime` if a host proxy, iframe sandbox, or CSP blocks workers.
 * - DOM STABILITY INVARIANT (Preventing Swallowed Clicks):
 *     Interactive controls updated during live playback MUST NOT replace their own
 *     DOM subtree on every tick (`lastRenderedPlayIcon` guards `#btn-transport-play`,
 *     `lastDemoBannerKey` guards `#demo-banner`, and `computeInspectorKey()` guards
 *     `#inspector-body`). Replacing child `<svg>`/`<button>` nodes between `mousedown`
 *     and `mouseup` causes browsers to cancel `click` events.
 * - SECURITY INVARIANT:
 *     Every string loaded from `localStorage` (`ResultsStore`) or dynamic runtime
 *     error path MUST pass through `escapeHtml()` before template interpolation.
 * - TECHNICAL DEBT / FUTURE MODULARIZATION SEAM:
 *     `main.ts` currently co-locates view rendering, inspector templates, and transport
 *     wiring (~2,900 LOC). Future refactors can extract `src/ui/views/{home,results,
 *     selftests,help}.ts` and `src/ui/configForm.ts` without touching engine/worker layers.
 */

import './styles/lab.css';
import { CONTRAST_METRIC_LABELS } from './engine/metrics.ts';
import { exportContrastsToCSV } from './engine/observer.ts';
import {
  SELF_TEST_DEFINITIONS,
  WORKER_SELF_TEST_DEFINITION,
  type SelfTestResult,
} from './engine/selfTests.ts';
import { diagnoseConfig, validateConfig } from './engine/simulation.ts';
import {
  CONDITION_DESCRIPTIONS,
  CONDITION_SHORT_LABELS,
  SOFTWARE_VERSION,
  type ConfigAdvisory,
  type ExperimentalCondition,
  type ExperimentSuiteResult,
  type SignalVisualEvent,
  type SimulationConfig,
  type SimulationLifecycleState,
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
  renderInteractionInspectorHTML,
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
import { newResultId, ResultsStore, type SavedResultEntry } from './ui/resultsStore.ts';
import { buildResultsLibrarySafeHtml } from './ui/resultsView.ts';
import { html, raw, safeLabel, setSafeHtml, type SafeHtml } from './ui/safeHtml.ts';
import { runBrowserWorkerSelfTest } from './ui/workerSelfTest.ts';
import { getDiscreteColor, getSymbolGlyph } from './viz/palette.ts';
import { WorldViewport, type ViewportSelection } from './viz/WorldViewport.ts';
import type {
  MainToWorkerMessage,
  SimulationSpeed,
  WorkerToMainMessage,
} from './worker/protocol.ts';
import { SimulationTransport } from './worker/simTransport.ts';

type WorkspaceView =
  | 'home'
  | 'culture'
  | 'experiments'
  | 'experiment'
  | 'results'
  | 'selftests'
  | 'help';

type ExperimentSubtab = 'simulation' | 'results' | 'communication' | 'genealogy';

type InspectorSelection =
  | ViewportSelection
  | { kind: 'interaction'; event: SignalVisualEvent };

interface ActivityLogItem {
  readonly id: number;
  readonly text: string;
  readonly timestamp: string;
  readonly interaction?: SignalVisualEvent;
}

const worker = new SimulationTransport({ readyTimeoutMs: 1200 });

const storageNotice = document.createElement('div');
storageNotice.id = 'storage-notice';
storageNotice.setAttribute('role', 'alert');
storageNotice.hidden = true;
storageNotice.style.cssText = 'position:fixed;bottom:1rem;left:50%;transform:translateX(-50%);z-index:9999;background:#ffe4ae;color:#321d00;padding:12px;border-radius:6px';
document.body.append(storageNotice);
const resultsStore = new ResultsStore((message) => {
  storageNotice.textContent = message;
  storageNotice.hidden = !message;
}, () => {
  renderLeftNavigation();
  if (activeView === 'results') {
    if (selectedResultId && !resultsStore.getById(selectedResultId)) selectedResultId = null;
    compareResultIds = compareResultIds.filter(id => resultsStore.getById(id));
    renderResultsLibraryView();
    renderInspector(true);
  }
});
await resultsStore.ready;

// Explicit Lifecycle & Diagnostics State
let lifecycleState: SimulationLifecycleState = 'initializing';
let workerConnectionState: 'connecting' | 'connected' | 'error' = 'connecting';
let lastWorkerMessageType = 'none';
let lastWorkerMessageAt = '—';
let lastRecordedError: string | null = null;
let lastActiveLoopId = 0;

// Application State
let activeView: WorkspaceView = 'home';
let activePreset: ExperimentPreset = EXPERIMENT_PRESETS[0]!;
let activeSubtab: ExperimentSubtab = 'simulation';
let activeConfig: SimulationConfig = { ...activePreset.config };
let currentSnapshot: SimulationSnapshot | null = null;
let currentSuiteResult: ExperimentSuiteResult | null = null;
let reopenedSavedEntry: SavedResultEntry | null = null;
let currentSelection: InspectorSelection = null;
let inspectedGeneration: number | null = null;
let selectedResultId: string | null = null;
let compareResultIds: string[] = [];

let isPlaying = false;
let isSuiteRunning = false;
let suiteProgressText = '';
let isDemoActive = false;
let isSelfTestsRunning = false;
let pending: SimulationConfig | null = null;
let advancedOpen: boolean | undefined;
let trialCount: number | undefined;
let pairedSeedsEnabled = true;
function confirmRestart() {
  return !currentSnapshot?.globalStep || currentSnapshot.isComplete ||
    window.confirm('Restart from round zero? This discards progress in the current run.');
}
let configValidationErrors: Record<string, string> = {};
let configHasPendingEdits = false;
let activityFeedOpen = false;
let activitySeq = 0;
let activityLog: ActivityLogItem[] = [];

const ALL_BROWSER_TEST_DEFS = [...SELF_TEST_DEFINITIONS, WORKER_SELF_TEST_DEFINITION];
let selfTestResults: SelfTestResult[] = ALL_BROWSER_TEST_DEFS.map((d) => ({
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
  btnOpenDiagnostics: byId<HTMLButtonElement>('btn-open-diagnostics'),
  btnResetLayout: byId<HTMLButtonElement>('btn-reset-layout'),
  btnClearResults: byId<HTMLButtonElement>('btn-clear-results'),
  diagnosticsModal: byId<HTMLDivElement>('diagnostics-modal'),
  btnCloseDiagnostics: byId<HTMLButtonElement>('btn-close-diagnostics'),
  diagnosticsBody: byId<HTMLDivElement>('diagnostics-body'),
  drawerBackdrop: byId<HTMLDivElement>('drawer-backdrop'),

  errorBanner: byId<HTMLDivElement>('error-banner'),
  errorBannerMsg: byId<HTMLSpanElement>('error-banner-msg'),
  btnErrorRecover: byId<HTMLButtonElement>('btn-error-recover'),
  btnErrorDismiss: byId<HTMLButtonElement>('btn-error-dismiss'),

  leftNavContent: byId<HTMLDivElement>('left-nav-content'),
  resizeLeft: byId<HTMLDivElement>('resize-left'),
  resizeRight: byId<HTMLDivElement>('resize-right'),

  viewHome: byId<HTMLElement>('view-home'),
  viewCulture: byId<HTMLElement>('view-culture'),
  viewExperiments: byId<HTMLElement>('view-experiments'),
  viewExperiment: byId<HTMLElement>('view-experiment'),
  viewResults: byId<HTMLElement>('view-results'),
  viewSelftests: byId<HTMLElement>('view-selftests'),
  viewHelp: byId<HTMLElement>('view-help'),

  expSubbarMeta: byId<HTMLDivElement>('experiment-subbar-meta'),
  savedBanner: byId<HTMLDivElement>('saved-banner'),
  demoBanner: byId<HTMLDivElement>('demo-banner'),
  subpanelSimulation: byId<HTMLDivElement>('subpanel-simulation'),
  subpanelResults: byId<HTMLDivElement>('subpanel-results'),
  subpanelCommunication: byId<HTMLDivElement>('subpanel-communication'),
  subpanelGenealogy: byId<HTMLDivElement>('subpanel-genealogy'),

  viewportStage: byId<HTMLDivElement>('viewport-stage'),
  viewportHost: byId<HTMLDivElement>('viewport-host'),
  viewportLegendTop: byId<HTMLDivElement>('viewport-legend-top'),
  viewportInteractionPill: byId<HTMLDivElement>('viewport-interaction-pill'),
  btnVpReset: byId<HTMLButtonElement>('btn-vp-reset'),
  btnVpFullscreen: byId<HTMLButtonElement>('btn-vp-fullscreen'),

  btnToggleActivity: byId<HTMLButtonElement>('btn-toggle-activity'),
  activityLatestPreview: byId<HTMLSpanElement>('activity-latest-preview'),
  activityCaret: byId<HTMLSpanElement>('activity-caret'),
  activityFeedBody: byId<HTMLDivElement>('activity-feed-body'),
  activityFeedList: byId<HTMLUListElement>('activity-feed-list'),

  expResultsSummary: byId<HTMLDivElement>('exp-results-summary'),
  expAblationCallout: byId<HTMLDivElement>('exp-ablation-callout'),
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
  btnTransportComplete: byId<HTMLButtonElement>('btn-transport-complete'),
  transportStepCurr: byId<HTMLSpanElement>('transport-step-curr'),
  transportStepTotal: byId<HTMLSpanElement>('transport-step-total'),
  transportProgressBar: byId<HTMLDivElement>('transport-progressbar'),
  transportProgressFill: byId<HTMLDivElement>('transport-progress-fill'),
  transportSpeed: byId<HTMLSelectElement>('transport-speed'),
};

// Mount crisp static icons
els.btnToggleLeft.innerHTML = icon('panelLeft', 16);
els.btnToggleRight.innerHTML = icon('panelRight', 16);
els.btnTopHelp.innerHTML = icon('help', 16);
els.btnTopSettings.innerHTML = icon('settings', 16);
els.btnCloseSettings.innerHTML = icon('close', 14);
els.btnCloseDiagnostics.innerHTML = icon('close', 14);
els.btnClearSelection.innerHTML = icon('close', 14);
els.btnTransportRestart.innerHTML = icon('restart', 15);
els.btnTransportPlay.innerHTML = icon('play', 16);
els.btnTransportStep.innerHTML = icon('step', 15);
els.btnTransportNextGen.innerHTML = icon('nextGen', 15);

// Read-only Three.js isometric viewport
const viewport = new WorldViewport(els.viewportHost, (selection) => {
  currentSelection = selection;
  if (selection) {
    layout.ensureRightOpen();
  }
  renderInspector(true);
});

// Resizable / Collapsible Layout Controller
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
  const bufferedPerGen = Math.min(cfg.archiveCapacity, cfg.trainingStepsPerGen);
  const retainedEst =
    cfg.condition === 'partial_deletion'
      ? Math.max(0, Math.round(bufferedPerGen * (1 - cfg.archiveDeletionFraction)))
      : bufferedPerGen;
  const perGenExposure =
    cfg.archiveExposureMode === 'single_pass'
      ? Math.min(cfg.archiveExposureSteps, retainedEst)
      : retainedEst > 0
        ? cfg.archiveExposureSteps
        : 0;
  return cfg.generations * cfg.trainingStepsPerGen + (archiveActive ? archiveGens * perGenExposure : 0);
}

function formatPct(val: number | null): string {
  return val === null ? '—' : `${(val * 100).toFixed(1)}%`;
}

function formatNum(val: number | null, digits = 3): string {
  return val === null ? '—' : val.toFixed(digits);
}

function pushActivity(text: string, interaction?: SignalVisualEvent): void {
  const now = new Date();
  const timestamp = now.toTimeString().slice(0, 8);
  activityLog.unshift({
    id: ++activitySeq,
    text,
    timestamp,
    interaction,
  });
  if (activityLog.length > 40) {
    activityLog.length = 40;
  }
  renderActivityFeed();
}

function resetActivityLog(initialMessage: string): void {
  activityLog = [];
  pushActivity(initialMessage);
}

function renderActivityFeed(): void {
  const latest = activityLog[0];
  els.activityLatestPreview.textContent = latest ? latest.text : 'No activity yet';

  if (!activityFeedOpen) return;
  const focusedRound = document.activeElement?.closest<HTMLElement>('[data-activity-id]')?.dataset.activityId;

  setSafeHtml(
    els.activityFeedList,
    html`${activityLog.map((item) =>
      item.interaction
        ? html`
            <li class="activity-feed-item clickable" data-activity-id="${item.id}">
              <button type="button" class="activity-round">${interaction(item.interaction)}</button>
              <span class="mono muted-note">${item.timestamp}</span>
            </li>
          `
        : html`
            <li class="activity-feed-item">
              <span>${item.text}</span>
              <span class="mono muted-note">${item.timestamp}</span>
            </li>
          `,
    )}`,
  );

  if (focusedRound) {
    const same = els.activityFeedList.querySelector<HTMLButtonElement>(`[data-activity-id="${focusedRound}"] button`);
    (same ?? els.btnToggleActivity).focus({ preventScroll: true });
  }
  els.activityFeedList
    .querySelectorAll<HTMLLIElement>('.activity-feed-item.clickable')
    .forEach((li) => {
      li.addEventListener('click', () => {
        const id = Number(li.dataset.activityId);
        const found = activityLog.find((a) => a.id === id);
        if (found?.interaction) {
          currentSelection = { kind: 'interaction', event: found.interaction };
          viewport.setSelection(null);
          layout.ensureRightOpen();
          renderInspector(true);
        }
      });
    });
}

function showErrorBanner(message: string): void {
  lastRecordedError = message;
  lifecycleState = 'error';
  els.errorBannerMsg.textContent = message;
  els.errorBanner.hidden = false;
  updateTransportBar();
  renderDiagnosticsIfOpen();
}

function clearErrorBanner(): void {
  els.errorBanner.hidden = true;
}

function updateViewportOverlays(
  snap: SimulationSnapshot,
  latestEvent?: SignalVisualEvent,
): void {
  setSafeHtml(
    els.viewportLegendTop,
    html`
      <span class="legend-chip"><span class="legend-swatch" style="background:#7da886;"></span>States (${snap.config.numStates})</span>
      <span class="legend-chip"><span class="legend-swatch" style="background:#cfa25a;"></span>Senders (${snap.config.numSenders})</span>
      <span class="legend-chip"><span class="legend-swatch" style="background:#67a99b;"></span>Receivers (${snap.config.numReceivers})</span>
      <span class="legend-chip"><span class="legend-swatch" style="background:#6e94be;"></span>Archive (${snap.activeArchiveSummary.retainedRecordCount})</span>
    `,
  );

  const ev = latestEvent ?? snap.recentInteractions[snap.recentInteractions.length - 1];
  if (!ev) {
    els.viewportInteractionPill.textContent = `Ready — ${snap.config.numSenders} sender(s), ${snap.config.numReceivers} receiver(s), ${snap.config.numStates} states initialized. Press Play or Step to observe.`;
    return;
  }

  const outcome = ev.success
    ? html`<span class="outcome-match">Match (+1)</span>`
    : html`<span class="outcome-miss">Miss (0)</span>`;
  const symColor = getDiscreteColor(ev.symbol);
  const phaseTag = ev.phase === 'archive_exposure' ? 'Archive read' : `Interaction #${ev.globalStep}`;

  setSafeHtml(
    els.viewportInteractionPill,
    html`
      <span class="mono">${phaseTag}</span> ·
      <strong>${ev.senderId}</strong> sees <span class="mono">S${ev.targetState}</span> →
      sends <span class="mono" style="color:${symColor};font-weight:600;">${getSymbolGlyph(ev.symbol)}</span> →
      <strong>${ev.receiverId}</strong> chooses <span class="mono">S${ev.receiverGuess}</span> ·
      ${outcome}
    `,
  );
}

// ==========================================================================
// Left Navigation Library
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
  ): SafeHtml => html`
    <button
      type="button"
      class="nav-item ${isActive ? 'active' : ''}"
      data-nav="${id}"
      title="${label}"
      aria-current="${isActive ? 'page' : 'false'}"
    >
      ${raw(icon(iconName, 16))}
      <span class="nav-item-text">${label}</span>
      ${badge ? html`<span class="nav-badge">${badge}</span>` : ''}
    </button>
  `;

  setSafeHtml(
    els.leftNavContent,
    html`
      <div class="nav-section">
        <div class="nav-section-label">Workspace</div>
        ${navButton('view:home', 'Home', 'home', activeView === 'home')}
        ${navButton('view:experiments', 'Experiments', 'flask', activeView === 'experiments')}
        ${navButton('view:culture', 'Culture Lab', 'flask', activeView === 'culture')}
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
        )}
      </div>

      <div class="nav-section">
        <div class="nav-section-label">Verification</div>
        ${navButton('view:selftests', 'Scientific Self-Tests', 'shield', activeView === 'selftests', selfTestBadge)}
      </div>
    `,
  );

  els.leftNavContent.querySelectorAll<HTMLButtonElement>('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.nav ?? '';
      layout.closeMobileDrawers();
      if (target.startsWith('preset:')) {
        const presetId = target.replace('preset:', '') as PresetId;
        openExperiment(presetId, { autoStartDemo: false, keepExistingIfSame: true });
      } else if (target.startsWith('view:')) {
        const view = target.replace('view:', '') as WorkspaceView;
        navigateToView(view);
      }
    });
  });
}

// ==========================================================================
// Workspace Routing (Preserves active simulation state on navigation)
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
  els.viewCulture.hidden = view !== 'culture';
  if (view === 'culture') mountCulture(els.viewCulture, triggerDownload);
  els.viewExperiments.hidden = view !== 'experiments';
  els.viewExperiment.hidden = view !== 'experiment';
  els.viewResults.hidden = view !== 'results';
  els.viewSelftests.hidden = view !== 'selftests';
  els.viewHelp.hidden = view !== 'help';

  const showTransport = view === 'experiment' && reopenedSavedEntry === null;
  els.transportBar.hidden = !showTransport;
  els.app.classList.toggle('no-transport', !showTransport);

  const titles: Record<WorkspaceView, string> = {
    home: 'Welcome',
    culture: 'Culture Lab',
    experiments: 'Experiments',
    experiment: reopenedSavedEntry
      ? `Saved Result: ${reopenedSavedEntry.experimentName}`
      : `${activePreset.code}: ${activePreset.title}`,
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
    renderSavedBanner();
    requestAnimationFrame(() => {
      viewport.resize();
      if (currentSnapshot) viewport.applySnapshot(currentSnapshot);
      redrawVisibleCharts();
    });
  }

  renderInspector(true);
}

function initializeExperimentConfig(config: SimulationConfig, resetLogs = true): boolean {
  const validation = validateConfig(config);
  configValidationErrors = validation.errors;
  if (!validation.valid) {
    renderInspector(true);
    return false;
  }

  clearErrorBanner();
  reopenedSavedEntry = null;
  pending = null;
  activeConfig = { ...validation.sanitized };
  configHasPendingEdits = false;
  currentSuiteResult = null;
  els.expSuiteContainer.hidden = true;
  els.expSuiteTable.innerHTML = '';
  els.expAblationCallout.hidden = true;
  currentSelection = null;
  inspectedGeneration = null;
  replayBanner = { state: 'idle', text: '' };
  lifecycleState = 'initializing';
  viewport.setSelection(null);

  if (resetLogs) {
    resetActivityLog(
      `Initialized ${activePreset.title}: ${activeConfig.numSenders} sender(s), ${activeConfig.numReceivers} receiver(s), ${activeConfig.numStates} states × ${activeConfig.numSymbols} symbols (seed ${activeConfig.seed}).`,
    );
  }

  sendToWorker({ type: 'INIT', config: activeConfig });
  return true;
}

function openExperiment(
  presetId: PresetId,
  options: {
    autoStartDemo?: boolean;
    keepExistingIfSame?: boolean;
    customConfig?: SimulationConfig;
  } = {},
): void {
  const preset = getPresetById(presetId);
  const switching =
    activePreset.id !== preset.id ||
    !currentSnapshot ||
    reopenedSavedEntry !== null ||
    Boolean(options.customConfig);

  activePreset = preset;
  isDemoActive = Boolean(options.autoStartDemo);
  reopenedSavedEntry = null;

  if (switching || !options.keepExistingIfSame || options.autoStartDemo) {
    advancedOpen = undefined;
    trialCount = undefined;
    pairedSeedsEnabled = true;
    const cfg = options.customConfig ? { ...options.customConfig } : { ...preset.config };
    els.transportSpeed.value = preset.defaultSpeed;
    initializeExperimentConfig(cfg, true);
  }

  setExperimentSubtab('simulation');
  navigateToView('experiment');
  renderDemoBanner();

  if (options.autoStartDemo) {
    const demoSpeed: SimulationSpeed = preset.defaultSpeed;
    els.transportSpeed.value = demoSpeed;
    sendToWorker({ type: 'PLAY', speed: demoSpeed });
  }
}

function setExperimentSubtab(tab: ExperimentSubtab): void {
  activeSubtab = tab;
  document.querySelectorAll<HTMLButtonElement>('.subtab-btn').forEach((btn) => {
    const active = btn.dataset.subtab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
  });

  els.subpanelSimulation.hidden = tab !== 'simulation';
  els.subpanelResults.hidden = tab !== 'results';
  els.subpanelCommunication.hidden = tab !== 'communication';
  els.subpanelGenealogy.hidden = tab !== 'genealogy';

  if (tab === 'results') {
    renderExperimentResultsSubtab();
  } else if (tab === 'communication') {
    renderExperimentCommunicationSubtab();
  } else if (tab === 'genealogy') {
    renderExperimentGenealogySubtab();
  }

  requestAnimationFrame(() => {
    if (tab === 'simulation') {
      viewport.resize();
      if (currentSnapshot) viewport.applySnapshot(currentSnapshot);
    } else if (tab === 'results') {
      renderExperimentResultsSubtab();
    }
  });
}

function getEffectiveSnapshotForDisplay(): SimulationSnapshot | null {
  if (!reopenedSavedEntry) return currentSnapshot;
  const e = reopenedSavedEntry;
  return {
    softwareVersion: SOFTWARE_VERSION,
    config: e.config,
    globalStep: computeTotalPlannedSteps(e.config),
    generation: Math.max(0, e.generations.length - 1),
    generationStep: e.config.trainingStepsPerGen,
    phase: 'complete',
    isComplete: true,
    agents: e.finalAgents,
    activeArchiveSummary: {
      conditionApplied: e.config.condition,
      originalRecordCount: 0,
      retainedRecordCount: 0,
      exposureStepBudget: 0,
      deletionFractionApplied: 0,
      recordStateSamples: [],
      recordSymbolSamples: [],
      recordRewardSamples: [],
    },
    liveLearningCurve: e.generations.flatMap((g) => g.learningCurve),
    completedGenerations: e.generations,
    genealogy: e.genealogy,
    interventions: e.interventions,
    recentInteractions: [],
    rawObservationCount: 0,
    rawObservationsTruncated: Boolean(e.rawObservationsTruncated),
    rawObservationsDropped: e.rawObservationsDropped ?? 0,
  };
}

function renderSavedBanner(): void {
  if (!reopenedSavedEntry || activeView !== 'experiment') {
    els.savedBanner.hidden = true;
    return;
  }
  const entry = reopenedSavedEntry;
  const dateStr = new Date(entry.executedAtIso).toLocaleString();
  els.savedBanner.hidden = false;
  setSafeHtml(
    els.savedBanner,
    html`
      <span>Viewing saved result: <strong>${entry.experimentName}</strong> (${dateStr} · Seed <span class="mono">${entry.config.seed}</span>)</span>
      <div class="action-row" style="flex:0 0 auto;">
        <button type="button" class="btn-primary btn-sm" id="btn-rerun-saved">Re-run with this configuration</button>
        <button type="button" class="btn-ghost btn-sm" id="btn-back-results">Back to Results</button>
      </div>
    `,
  );
  els.savedBanner.querySelector('#btn-rerun-saved')?.addEventListener('click', () => {
    openExperiment(entry.presetId, { customConfig: { ...entry.config } });
  });
  els.savedBanner.querySelector('#btn-back-results')?.addEventListener('click', () => {
    reopenedSavedEntry = null;
    navigateToView('results');
  });
}

// ==========================================================================
// View Renderers: Home, Experiments, Results, Self-Tests, Help
// ==========================================================================

function renderPresetCard(preset: ExperimentPreset): SafeHtml {
  const comparison = {
    first_contact: 'Compare with random guessing. One seed cannot establish reliable learning.',
    demo_working_comm: 'Compare with scrambled delivery. The strategy is supplied in advance.',
    radio_silence: 'Compare intact and randomized delivery. A drop alone cannot establish inheritance.',
    ancestral_memory: 'Compare with no records. Copying learned tables is a separate positive control.',
    shattered_archives: 'Compare intact and scrambled records. Fewer surviving examples can change exposure.',
    custom_lab: 'Start with no records as a baseline. Change one factor and repeat across seeds.',
  }[preset.id];
  const isControl = preset.id === 'demo_working_comm';
  return html`
    <article class="preset-card" data-preset-card="${preset.id}">
      <div class="preset-card-top">
        <span class="preset-code">${preset.code}</span>
        ${preset.badge ? html`<span class="preset-badge ${isControl ? 'control' : ''}">${preset.badge}</span>` : ''}
      </div>
      <h3 class="preset-title">${preset.title}</h3>
      <p class="preset-question">${preset.researchQuestion}</p>
      <p class="preset-summary">${preset.summary}</p>
      <details class="experiment-guide"><summary>What to expect and compare</summary>
        <p>${preset.expectedObservations}</p><p>${comparison}</p>
      </details>
      <div class="preset-footer">
        <span class="muted-note">${preset.config.numSenders}S·${preset.config.numReceivers}R · ${safeLabel(CONDITION_SHORT_LABELS, preset.config.condition, 'Unknown')}</span>
        <button type="button" class="btn-secondary btn-sm" data-launch-preset="${preset.id}">
          Open ${raw(icon('arrowRight', 13))}
        </button>
      </div>
    </article>
  `;
}

function renderHomeView(): void {
  setSafeHtml(
    els.viewHome,
    html`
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
              ${raw(icon('play', 14))} Run the introductory demo
            </button>
            <button type="button" class="btn-secondary" id="btn-home-control-demo">
              ${raw(icon('check', 14))} Watch fixed-policy control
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
          <h3 class="section-heading">Guided experiments &amp; controls</h3>
          <span class="section-sub">All presets run the genuine deterministic engine</span>
        </div>
        <div class="preset-grid">
          ${EXPERIMENT_PRESETS.map(renderPresetCard)}
        </div>
      </div>
    `,
  );

  els.viewHome.querySelector('#btn-home-demo')?.addEventListener('click', () => {
    openExperiment('first_contact', { autoStartDemo: true });
  });
  els.viewHome.querySelector('#btn-home-control-demo')?.addEventListener('click', () => {
    openExperiment('demo_working_comm', { autoStartDemo: true });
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
  setSafeHtml(
    els.viewExperiments,
    html`
      <div class="page-wrap" style="padding: 28px 34px 40px;">
        <div class="page-header">
          <div>
            <h2 class="page-title">Experiment Library</h2>
            <p class="page-subtitle">
              Compare a fixed-policy positive control against untrained agents learning from scratch, test
              communication ablation and archive inheritance, or configure custom protocols in the Custom Laboratory.
            </p>
          </div>
        </div>
        <div class="preset-grid">
          ${EXPERIMENT_PRESETS.map(renderPresetCard)}
        </div>
      </div>
    `,
  );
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

let lastDemoBannerKey = '';

function renderDemoBanner(): void {
  if (!isDemoActive || activeView !== 'experiment' || reopenedSavedEntry !== null) {
    els.demoBanner.hidden = true;
    lastDemoBannerKey = '';
    return;
  }

  const snap = currentSnapshot;
  const chancePct = snap ? (100 / snap.config.numStates).toFixed(0) : '25';
  const isFixed = activePreset.id === 'demo_working_comm';
  els.demoBanner.hidden = false;

  const mode = !snap || snap.globalStep === 0 ? 'pre' : !snap.isComplete ? 'run' : 'done';
  const bannerKey = `${mode}:${activePreset.id}`;

  if (mode === 'run' && lastDemoBannerKey === bannerKey) {
    // Update only text nodes in-place so the Exit Demo button is never detached mid-click
    const recent = snap!.liveLearningCurve[snap!.liveLearningCurve.length - 1];
    const recentStr = recent ? `${(recent.rollingAccuracy * 100).toFixed(1)}%` : 'measuring…';
    const titleEl = els.demoBanner.querySelector<HTMLElement>('.demo-banner-title');
    const bodyEl = els.demoBanner.querySelector<HTMLElement>('.demo-banner-body');
    if (titleEl) {
      titleEl.textContent = `${isFixed ? 'Positive Control' : 'Introductory Demo'} · Interaction ${snap!.globalStep} / ${computeTotalPlannedSteps(snap!.config)}`;
    }
    if (bodyEl) {
      setSafeHtml(
        bodyEl,
        html`Practice accuracy: <strong>${recentStr}</strong> vs. random chance (${chancePct}%). ${recent ? accuracy(recent.rollingAccuracy, 1 / snap!.config.numStates, recent.step) : ''}. ${isFixed ? 'Predefined mapping demonstrates working signaling.' : 'Watch agents update their Q-tables after matches (+1) and misses (0).'} Pause with Space or click Finish to jump to evaluation.`,
      );
    }
    return;
  }

  lastDemoBannerKey = bannerKey;

  if (mode === 'pre') {
    setSafeHtml(
      els.demoBanner,
      html`
        <div class="demo-banner-text">
          <span class="demo-banner-title">${isFixed ? 'Demo A · Fixed-Policy Positive Control (Not Emergent Learning)' : 'Demo B · Experiment 01: First Contact (Learning From Scratch)'}</span>
          <span class="demo-banner-body">The Sender (left) observes a target shape and sends a symbol across the channel. The Receiver (right) sees only the symbol and tries to identify the shape.</span>
        </div>
        <div class="demo-banner-actions">
          <button type="button" class="btn-ghost btn-sm" id="btn-demo-exit">Exit demo</button>
        </div>
      `,
    );
  } else if (mode === 'run') {
    const recent = snap!.liveLearningCurve[snap!.liveLearningCurve.length - 1];
    const recentStr = recent ? `${(recent.rollingAccuracy * 100).toFixed(1)}%` : 'measuring…';
    setSafeHtml(
      els.demoBanner,
      html`
        <div class="demo-banner-text">
          <span class="demo-banner-title">${isFixed ? 'Positive Control' : 'Introductory Demo'} · Interaction ${snap!.globalStep} / ${computeTotalPlannedSteps(snap!.config)}</span>
          <span class="demo-banner-body">Practice accuracy: <strong>${recentStr}</strong> vs. random chance (${chancePct}%). ${recent ? accuracy(recent.rollingAccuracy, 1 / snap!.config.numStates, recent.step) : ''}. ${isFixed ? 'Predefined mapping demonstrates working signaling.' : 'Watch agents update their Q-tables after matches (+1) and misses (0).'} Pause with Space or click Finish to jump to evaluation.</span>
        </div>
        <div class="demo-banner-actions">
          <button type="button" class="btn-ghost btn-sm" id="btn-demo-exit">Exit demo</button>
        </div>
      `,
    );
  } else {
    const interp = interpretCompletedRun(
      activePreset,
      snap!.completedGenerations,
      snap!.config.agentArchitecture,
    );
    const nextPreset = activePreset.nextPresetId ? getPresetById(activePreset.nextPresetId) : null;
    setSafeHtml(
      els.demoBanner,
      html`
        <div class="demo-banner-text">
          <span class="demo-banner-title">Demo complete · ${interp.headline}</span>
          <span class="demo-banner-body">${interp.summary}</span>
        </div>
        <div class="demo-banner-actions">
          <button type="button" class="btn-secondary btn-sm" id="btn-demo-results">Inspect results</button>
          ${
            nextPreset
              ? html`<button type="button" class="btn-primary btn-sm" id="btn-demo-next">Next: ${nextPreset.title} ${raw(icon('arrowRight', 13))}</button>`
              : ''
          }
          <button type="button" class="btn-ghost btn-sm" id="btn-demo-exit">Dismiss</button>
        </div>
      `,
    );
  }

  els.demoBanner.querySelector('#btn-demo-exit')?.addEventListener('click', () => {
    isDemoActive = false;
    renderDemoBanner();
  });
  els.demoBanner.querySelector('#btn-demo-results')?.addEventListener('click', () => {
    setExperimentSubtab('results');
  });
  els.demoBanner.querySelector('#btn-demo-next')?.addEventListener('click', () => {
    if (activePreset.nextPresetId) {
      openExperiment(activePreset.nextPresetId, { autoStartDemo: false });
    }
  });
}

// ==========================================================================
// Experiment Subtabs: Results, Communication, Genealogy
// ==========================================================================

function renderExperimentResultsSubtab(): void {
  const snap = getEffectiveSnapshotForDisplay();
  if (!snap) return;

  const latest = snap.completedGenerations[snap.completedGenerations.length - 1] ?? null;
  const chancePct = (100 / snap.config.numStates).toFixed(1);

  setSafeHtml(
    els.expResultsSummary,
    html`
      <div class="metric-tile">
        <div class="metric-tile-label">Final test · Frozen evaluation accuracy</div>
        <div class="metric-tile-value">${latest ? formatPct(latest.evalAccuracy) : 'Not yet available'}</div>
        <div class="metric-tile-sub">${latest ? `${accuracy(latest.evalAccuracy, latest.chanceBaseline, latest.evalSampleCount)} · Gen ${latest.generation} · N = ${latest.evalSampleCount} (ε = 0)` : 'Completes at end of generation'}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-tile-label">Ablated channel accuracy (random delivery)</div>
        <div class="metric-tile-value">${latest ? formatPct(latest.ablatedAccuracy) : '—'}</div>
        <div class="metric-tile-sub">Theoretical chance: ${chancePct}%</div>
      </div>
      <div class="metric-tile">
        <div class="metric-tile-label">Target–message association (NMI)</div>
        <div class="metric-tile-value">${latest ? formatNum(latest.normalizedMutualInformation, 2) : '—'}</div>
        <div class="metric-tile-sub">${latest ? `I(S;M) = ${latest.mutualInformationBits.toFixed(2)} bits` : 'Empirical frozen eval'}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-tile-label">Average practice reward (AUC)</div>
        <div class="metric-tile-value">${latest ? formatNum(latest.learningEfficiencyAUC, 2) : '—'}</div>
        <div class="metric-tile-sub">${latest ? `Early 20%: ${formatPct(latest.earlyTrainingAccuracy)}` : 'Training phase metric'}</div>
      </div>
      <div class="metric-tile">
        <div class="metric-tile-label">Ancestral similarity</div>
        <div class="metric-tile-value">${latest ? formatPct(latest.ancestralSimilarityPrev) : '—'}</div>
        <div class="metric-tile-sub">${latest && latest.semanticDriftStep !== null ? `Semantic drift: ${(latest.semanticDriftStep * 100).toFixed(1)}%` : 'Requires ≥ 2 generations'}</div>
      </div>
    `,
  );

  // Dedicated Normal vs. Ablated comparison callout (especially informative for Radio Silence)
  if (latest) {
    const normPct = Math.round(latest.evalAccuracy * 100);
    const ablPct = Math.round(latest.ablatedAccuracy * 100);
    const chPct = Math.round(latest.chanceBaseline * 100);
    els.expAblationCallout.hidden = false;
    setSafeHtml(
      els.expAblationCallout,
      html`
        <div class="block-head">Communication ablation comparison (frozen policy, no retraining)</div>
        <div class="ablation-bars">
          <div class="ablation-bar-row">
            <span>Normal channel</span>
            <div class="ablation-track"><div class="ablation-fill" style="width:${normPct}%;background:var(--status-ok);"></div></div>
            <span class="mono">${formatPct(latest.evalAccuracy)}</span>
          </div>
          <div class="ablation-bar-row">
            <span>Ablated (random symbol)</span>
            <div class="ablation-track"><div class="ablation-fill" style="width:${ablPct}%;background:var(--status-err);"></div></div>
            <span class="mono">${formatPct(latest.ablatedAccuracy)}</span>
          </div>
          <div class="ablation-bar-row">
            <span>Theoretical chance (1/|S|)</span>
            <div class="ablation-track"><div class="ablation-fill" style="width:${chPct}%;background:var(--text-muted);"></div></div>
            <span class="mono">${formatPct(latest.chanceBaseline)}</span>
          </div>
        </div>
        <p class="muted-note" style="margin-top:8px;">
          Ablation delta: <strong class="mono">${(latest.ablationDelta * 100).toFixed(1)} percentage points</strong>.
          Both evaluations test identical frozen agents on identical target-state sequences; only delivered symbols are randomized under ablation.
        </p>
      `,
    );
  } else {
    els.expAblationCallout.hidden = true;
  }

  const openSections = Array.from(document.querySelectorAll<HTMLDetailsElement>(
    '#subpanel-results details[open]'), d => d.id || d.parentElement?.id).filter(Boolean);
  const notes = document.getElementById('research-notes')!;
  setSafeHtml(notes, researchNotes(snap, reopenedSavedEntry ? reopenedSavedEntry.executionEnvironment ?? 'Unknown environment' : worker.getInfo().mode, !!reopenedSavedEntry, reopenedSavedEntry?.experimentName ?? activePreset.title));
  chartTables(snap);
  for (const id of openSections) {
    const host = document.getElementById(id!);
    const details = host instanceof HTMLDetailsElement ? host : host?.querySelector('details');
    if (details) details.open = true;
  }
  renderLearningCurveChart(els.chartLearning, snap);
  renderGenerationMetricsChart(
    els.chartGenerations,
    snap.completedGenerations,
    snap.config.numStates,
  );

  const suiteToShow = reopenedSavedEntry ? reopenedSavedEntry.suiteResult : currentSuiteResult;
  if (suiteToShow && suiteToShow.aggregates.length > 0) {
    els.expSuiteContainer.hidden = false;
    renderSuiteComparisonChart(els.chartSuite, suiteToShow);
    setSafeHtml(els.expSuiteTable, buildSuiteTableSafeHtml(suiteToShow));
    els.expSuiteTable
      .querySelector('#btn-export-contrasts-csv')
      ?.addEventListener('click', () => {
        triggerDownload(
          `palimpsest_contrasts_s${suiteToShow.suiteConfig.baseSeed}.csv`,
          exportContrastsToCSV(suiteToShow),
          'text/csv;charset=utf-8',
        );
      });
  } else {
    els.expSuiteContainer.hidden = true;
  }
}

function buildSuiteTableSafeHtml(suite: ExperimentSuiteResult): SafeHtml {
  const pm = (mean: number | null, sd: number | null, pct = false) => {
    if (mean === null) return '—';
    if (sd === null || suite.suiteConfig.trialsPerCondition < 2)
      return (pct ? formatPct(mean) : mean.toFixed(3)) + ' (SD unavailable)';
    const s = sd;
    return pct
      ? `${(mean * 100).toFixed(1)}% ± ${(s * 100).toFixed(1)}%`
      : `${mean.toFixed(3)} ± ${s.toFixed(3)}`;
  };
  const fmtSigned = (v: number | null, digits = 3, pct = false) => {
    if (v === null) return '—';
    const sign = v > 0 ? '+' : '';
    return pct ? `${sign}${(v * 100).toFixed(1)}pp` : `${sign}${v.toFixed(digits)}`;
  };

  const lowConvConditions = suite.aggregates.filter(
    (a) => a.convergedFraction !== null && a.convergedFraction < 0.8,
  );
  const underTrainedBanner: SafeHtml | string =
    lowConvConditions.length > 0
      ? html`<div id="suite-undertrained-banner" class="dirty-notice" role="status" style="margin: 8px 0 10px;">
          <strong>Under-trained regime advisory:</strong>
          ${lowConvConditions
            .map(
              (a) =>
                `${safeLabel(CONDITION_SHORT_LABELS, a.condition, 'Unknown')} (${Math.round((a.convergedFraction ?? 0) * 100)}% converged)`,
            )
            .join(', ')}
          fell below the 80% trial convergence threshold. Consider increasing training steps per generation before drawing strong condition comparisons.
        </div>`
      : '';

  const contrasts = suite.contrasts ?? [];
  const contrastsSection: SafeHtml | string =
    contrasts.length > 0
      ? html`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:16px 0 6px;">
        <div class="block-head" style="margin:0;">
          ${suite.suiteConfig.pairedSeeds ? 'Paired' : 'Unpaired'} contrasts vs. ${safeLabel(CONDITION_SHORT_LABELS, contrasts[0]!.referenceCondition, 'Unknown')} (95% bootstrap CI, 2,000 resamples)
        </div>
        <button type="button" class="btn-secondary btn-sm" id="btn-export-contrasts-csv">
          ${raw(icon('download', 13))} Contrasts CSV
        </button>
      </div>
      <p>Each difference subtracts the reference from the listed condition. Accuracy differences use percentage points (pp). ${suite.suiteConfig.pairedSeeds ? 'n counts matched seed pairs. Standardized effects divide by the SD of paired differences.' : 'n is the smaller usable trial count. Standardized effects use the pooled SD.'} An interval spanning zero leaves the direction uncertain. A missing interval is not evidence of equality.</p>
      <table class="data-table" id="exp-contrasts-table">
        <thead>
          <tr>
            <th>Condition vs. Ref</th>
            <th>Metric</th>
            <th>n</th>
            <th>Mean Diff</th>
            <th>SD</th>
            <th>SE</th>
            <th>${suite.suiteConfig.pairedSeeds ? 'Cohen’s dz' : 'Cohen’s d'}</th>
            <th>95% Bootstrap CI</th>
          </tr>
        </thead>
        <tbody>
          ${contrasts.map((c) => {
            const ciStr =
              c.n >= 2 && c.ci95Low !== null && c.ci95High !== null
                ? `[${fmtSigned(c.ci95Low, 3, true)}, ${fmtSigned(c.ci95High, 3, true)}]`
                : '—';
            return html`
              <tr>
                <td>${safeLabel(CONDITION_SHORT_LABELS, c.condition, 'Unknown')} − ${safeLabel(CONDITION_SHORT_LABELS, c.referenceCondition, 'Unknown')}</td>
                <td>${safeLabel(CONTRAST_METRIC_LABELS, c.metric, String(c.metric))}</td>
                <td class="mono">${c.n}</td>
                <td class="mono">${fmtSigned(c.meanDiff, 3, true)}</td>
                <td class="mono">${c.sdDiff !== null ? `${(c.sdDiff * 100).toFixed(1)}pp` : '—'}</td>
                <td class="mono">${c.seDiff !== null ? `${(c.seDiff * 100).toFixed(1)}pp` : '—'}</td>
                <td class="mono">${c.cohensDz !== null ? c.cohensDz.toFixed(2) : '—'}</td>
                <td class="mono">${ciStr}</td>
              </tr>
            `;
          })}
        </tbody>
      </table>
    `
      : '';

  return html`
    ${underTrainedBanner}
    <details><summary>Comparison settings and trial seeds</summary>
      <pre>${JSON.stringify({ software: suite.softwareVersion, schema: suite.schemaVersion,
        protocol: suite.suiteConfig, trials: suite.trials.map(t => [t.condition, t.trialIndex, t.seed]) }, null, 2)}</pre>
    </details>
    <p>Each group shows one condition on a 0–1 scale. Compare final accuracy with random delivery and chance. Early accuracy and similarity exclude the founding generation. Trials remain in the analysis even if they did not converge.</p>
    <p class="muted-note" style="margin: 10px 0 8px;">
      Base seed ${suite.suiteConfig.baseSeed} · ${suite.suiteConfig.trialsPerCondition} independent trials/condition ·
      Paired seeds: ${suite.suiteConfig.pairedSeeds ? 'Yes' : 'No'} ·
      Exposure mode: ${suite.suiteConfig.baseConfig.archiveExposureMode} ·
      ${suite.suiteConfig.trialsPerCondition < 2 ? 'One trial cannot estimate between-run variation.' : 'Values report Mean ± 1 sample SD across trials.'}
    </p>
    <table class="data-table">
      <thead>
        <tr>
          <th>Condition</th>
          <th>Trials</th>
          <th>Converged</th>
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
        ${suite.aggregates.map(
          (a) => html`
          <tr>
            <td>${safeLabel(CONDITION_SHORT_LABELS, a.condition, 'Unknown')}</td>
            <td class="mono">${a.trialCount}</td>
            <td class="mono">${a.convergedFraction !== null ? `${Math.round(a.convergedFraction * 100)}%` : '—'}</td>
            <td class="mono">${pm(a.finalEvalAccuracyMean, a.finalEvalAccuracySD, true)}</td>
            <td class="mono">${pm(a.finalAblatedAccuracyMean, a.finalAblatedAccuracySD, true)}</td>
            <td class="mono">${pm(a.postGenEarlyAccuracyMean, a.postGenEarlyAccuracySD, true)}</td>
            <td class="mono">${pm(a.finalNMIMean, a.finalNMISD)}</td>
            <td class="mono">${pm(a.postGenCompatibilityPrevMean, a.postGenCompatibilityPrevSD, true)}</td>
            <td class="mono">${pm(a.postGenAncestralSimilarityPrevMean, a.postGenAncestralSimilarityPrevSD)}</td>
            <td class="mono">${pm(a.postGenSemanticDriftStepMean, a.postGenSemanticDriftStepSD)}</td>
          </tr>
        `,
        )}
      </tbody>
    </table>
    ${contrastsSection}
  `;
}

function renderExperimentCommunicationSubtab(): void {
  const snap = getEffectiveSnapshotForDisplay();
  if (!snap) return;
  renderDictionary(byId('dictionary'), snap, triggerDownload, () => navigateToView('culture'));
  renderSymbolMeaningPanel(els.commMatrixHost, snap, inspectedGeneration);
  const selectedId = currentSelection?.kind === 'agent' ? currentSelection.id : null;
  renderAgentInspectorPanel(els.commAgentHost, snap, selectedId, (id) => {
    currentSelection = { kind: 'agent', id };
    viewport.setSelection({ kind: 'agent', id });
    renderExperimentCommunicationSubtab();
    renderInspector(true);
  });
}

function renderExperimentGenealogySubtab(): void {
  const snap = getEffectiveSnapshotForDisplay();
  if (!snap) return;
  renderGenealogySVG(els.genealogyHost, snap, inspectedGeneration, (gen) => {
    inspectedGeneration = gen;
    renderExperimentGenealogySubtab();
    setExperimentSubtab('communication');
  });

  const gens = snap.completedGenerations;
  if (gens.length === 0) {
    setSafeHtml(
      els.generationTableHost,
      html`<div class="empty-state">Not yet available — complete at least one generation to populate measurements.</div>`,
    );
    return;
  }

  setSafeHtml(
    els.generationTableHost,
    html`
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
          ${gens.map(
            (g) => html`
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
          )}
        </tbody>
      </table>
    `,
  );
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
  setSafeHtml(
    els.viewResults,
    buildResultsLibrarySafeHtml({
      entries,
      selectedResultId,
      compareResultIds,
    }),
  );

  if (entries.length === 0) {
    return;
  }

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
// Scientific Self-Tests View (12 Genuine Browser Checks)
// ==========================================================================

function renderSelfTestsView(): void {
  const passed = selfTestResults.filter((r) => r.status === 'pass').length;
  const failed = selfTestResults.filter((r) => r.status === 'fail' || r.status === 'error').length;
  const ran = passed + failed;

  const summaryLine = isSelfTestsRunning
    ? `Executing genuine engine & worker verification checks (${ran}/${selfTestResults.length})…`
    : ran === 0
      ? 'No self-tests have been executed in this session yet.'
      : `Executed ${ran} checks: ${passed} passed, ${failed} failed/errored.`;

  const statusLabel = (s: SelfTestResult['status']) =>
    s === 'not_run'
      ? 'Not run'
      : s === 'running'
        ? 'Running'
        : s === 'pass'
          ? 'Passed'
          : s === 'fail'
            ? 'Failed'
            : 'Error';

  const runBtn = isSelfTestsRunning
    ? html`<button type="button" class="btn-primary" id="btn-run-selftests" disabled>${raw(icon('shield', 15))} Running checks…</button>`
    : html`<button type="button" class="btn-primary" id="btn-run-selftests">${raw(icon('shield', 15))} Run all self-tests</button>`;

  setSafeHtml(
    els.viewSelftests,
    html`
      <div class="page-wrap">
        <div class="page-header">
          <div>
            <h2 class="page-title">Scientific Self-Tests</h2>
            <p class="page-subtitle">
              Execute 12 genuine in-browser checks verifying initialization, determinism, memory resets,
              channel isolation, archive transforms, metric accuracy, exports, UI integration, and live
              Web Worker communication.
            </p>
          </div>
          ${runBtn}
        </div>

        <div class="notice-box">
          <strong>Software verification vs. scientific hypotheses:</strong>
          Passing these checks establishes evidence that the simulation implementation obeys its documented
          invariants. It does <em>not</em> establish the truth of any research hypothesis about informational
          inheritance. Engine checks share code directly with Vitest (<code>src/engine/selfTests.ts</code>).
          <div style="margin-top:6px;color:var(--text-primary);">${summaryLine}</div>
        </div>

        <div class="selftest-list">
          ${selfTestResults.map(
            (r) => html`
            <article class="selftest-row" data-selftest-id="${r.id}">
              <div class="selftest-top">
                <div class="selftest-name">${r.name}</div>
                <div class="selftest-meta">
                  ${r.durationMs !== null ? html`<span class="mono muted-note">${r.durationMs.toFixed(1)} ms</span>` : ''}
                  <span class="status-pill ${r.status}">
                    ${raw(r.status === 'pass' ? icon('check', 12) : r.status === 'fail' || r.status === 'error' ? icon('alert', 12) : icon('circle', 12))}
                    ${statusLabel(r.status)}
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
                  <div class="selftest-col-text">${r.observed}${r.diagnostic ? html`<br/><span style="color:var(--status-err);">Diagnostic: ${r.diagnostic}</span>` : ''}</div>
                </div>
              </div>
            </article>
          `,
          )}
        </div>
      </div>
    `,
  );

  els.viewSelftests.querySelector('#btn-run-selftests')?.addEventListener('click', () => {
    if (isSelfTestsRunning) return;
    isSelfTestsRunning = true;
    selfTestResults = ALL_BROWSER_TEST_DEFS.map((d) => ({
      ...d,
      status: 'running',
      observed: 'Running…',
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

  setSafeHtml(
    els.viewHelp,
    html`
      <div class="help-layout">
        <nav class="help-toc" aria-label="Help sections">
          ${HELP_SECTIONS.map(
            (s) => html`<a class="help-toc-link" href="#help-${s.id}">${s.title}</a>`,
          )}
        </nav>
        <div class="help-article">
          <div>
            <h2 class="page-title">PALIMPSEST Documentation</h2>
            <p class="page-subtitle">Plain-language guide to the laboratory, experimental controls, metrics, and scientific limitations (v${SOFTWARE_VERSION}).</p>
          </div>
          ${HELP_SECTIONS.map(
            (s) => html`
            <section class="help-section" id="help-${s.id}">
              <h3>${s.title}</h3>
              ${raw(s.html)}
            </section>
          `,
          )}
        </div>
      </div>
    `,
  );
}

// ==========================================================================
// Developer Diagnostics Modal
// ==========================================================================

function renderDiagnosticsIfOpen(): void {
  if (els.diagnosticsModal.hidden) return;
  const vp = viewport.getDiagnostics();
  const snap = currentSnapshot;
  const transportInfo = worker.getInfo();

  setSafeHtml(
    els.diagnosticsBody,
    html`
      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Lifecycle state</span><span class="prop-v mono">${lifecycleState}</span></div>
        <div class="prop-item"><span class="prop-k">Worker connection</span><span class="prop-v mono">${workerConnectionState}</span></div>
        <div class="prop-item"><span class="prop-k">Execution transport</span><span class="prop-v mono">${transportInfo.mode}</span></div>
        <div class="prop-item"><span class="prop-k">Active experiment</span><span class="prop-v mono">${activePreset.id}</span></div>
        <div class="prop-item"><span class="prop-k">Interaction counter</span><span class="prop-v mono">${snap?.globalStep ?? 0}</span></div>
        <div class="prop-item"><span class="prop-k">Rendered agents</span><span class="prop-v mono">${vp.renderedAgentCount} (${vp.renderedSenderCount}S / ${vp.renderedReceiverCount}R)</span></div>
        <div class="prop-item"><span class="prop-k">Renderer status</span><span class="prop-v mono">${vp.rendererStatus} (${vp.canvasWidth}×${vp.canvasHeight})</span></div>
        <div class="prop-item"><span class="prop-k">Last worker message</span><span class="prop-v mono">${lastWorkerMessageType}</span></div>
        <div class="prop-item"><span class="prop-k">Last message time</span><span class="prop-v mono">${lastWorkerMessageAt}</span></div>
        <div class="prop-item"><span class="prop-k">Active loop token</span><span class="prop-v mono">#${lastActiveLoopId}</span></div>
        <div class="prop-item"><span class="prop-k">Raw observations</span><span class="prop-v mono">${snap ? `${snap.rawObservationCount.toLocaleString()}${snap.rawObservationsTruncated ? ` (truncated: ${snap.rawObservationsDropped.toLocaleString()} dropped)` : ''}` : '0'}</span></div>
        <div class="prop-item prop-full"><span class="prop-k">Last error / fallback note</span><span class="prop-v">${lastRecordedError ?? transportInfo.fallbackReason ?? 'None'}</span></div>
      </div>

      <div class="inspector-subsection">
        <div class="subsection-title">Applied configuration</div>
        <pre class="diag-pre">${JSON.stringify(snap?.config ?? activeConfig, null, 2)}</pre>
      </div>

      <div class="inspector-subsection">
        <div class="subsection-title">Latest snapshot summary</div>
        <pre class="diag-pre">${JSON.stringify(
          snap
            ? {
                generation: snap.generation,
                globalStep: snap.globalStep,
                phase: snap.phase,
                isComplete: snap.isComplete,
                completedGenerations: snap.completedGenerations.length,
                rawObservationCount: snap.rawObservationCount,
                rawObservationsTruncated: snap.rawObservationsTruncated,
                rawObservationsDropped: snap.rawObservationsDropped,
                activeArchiveRecords: snap.activeArchiveSummary.retainedRecordCount,
              }
            : null,
          null,
          2,
        )}</pre>
      </div>

      <div class="action-row">
        <button type="button" class="btn-danger btn-sm" id="btn-diag-sim-error">
          Simulate worker error (test recovery)
        </button>
        <button type="button" class="btn-secondary btn-sm" id="btn-diag-refresh">
          Refresh diagnostics
        </button>
      </div>
    `,
  );

  els.diagnosticsBody.querySelector('#btn-diag-sim-error')?.addEventListener('click', () => {
    els.diagnosticsModal.hidden = true;
    els.btnTopSettings.focus();
    sendToWorker({
      type: 'SIMULATE_ERROR',
      reason: 'Controlled worker exception triggered from Developer Diagnostics.',
    });
  });

  els.diagnosticsBody.querySelector('#btn-diag-refresh')?.addEventListener('click', () => {
    renderDiagnosticsIfOpen();
  });
}

// ==========================================================================
// Contextual Right Inspector (Properties Panel)
// ==========================================================================

function computeInspectorKey(): string {
  if (activeView === 'culture') return 'culture';
  if (activeView === 'home') return 'home';
  if (activeView === 'experiments') return 'experiments';
  if (activeView === 'help') return 'help';
  if (activeView === 'selftests') {
    return `selftests:${isSelfTestsRunning}:${selfTestResults.filter((r) => r.status === 'pass').length}`;
  }
  if (activeView === 'results') {
    return `results:${selectedResultId ?? 'none'}:${resultsStore.list().length}`;
  }

  if (reopenedSavedEntry) {
    return `saved_reopen:${reopenedSavedEntry.id}`;
  }

  if (currentSelection?.kind === 'interaction') {
    return `interaction:${currentSelection.event.globalStep}`;
  }
  if (currentSelection?.kind === 'agent') {
    return `agent:${currentSelection.id}:${currentSnapshot?.generation ?? 0}`;
  }
  if (currentSelection?.kind === 'archive') {
    return `archive:${currentSnapshot?.generation ?? 0}:${currentSnapshot?.activeArchiveSummary.retainedRecordCount ?? 0}`;
  }

  const errKeys = Object.keys(configValidationErrors).sort().join(',');
  if (!currentSnapshot || (currentSnapshot.globalStep === 0 && !isPlaying && !isSuiteRunning)) {
    return `exp_pre:${activePreset.id}:${activeConfig.mode}:${activeConfig.condition}:${errKeys}:${configHasPendingEdits}`;
  }
  if (currentSnapshot.isComplete && !isSuiteRunning) {
    return `exp_done:${activePreset.id}:${currentSnapshot.globalStep}:${Boolean(currentSuiteResult)}:${errKeys}`;
  }
  return `exp_run:${activePreset.id}:${lifecycleState}:${isSuiteRunning}:${isPlaying}:${errKeys}`;
}

function buildConfigurationFormSafeHtml(
  cfg: SimulationConfig,
  openAdvancedByDefault: boolean,
  requiresRestartNotice: boolean,
): SafeHtml {
  cfg = pending ?? cfg;
  const advisories = diagnoseConfig(cfg);
  const dirtyDiv = configHasPendingEdits
    ? html`<div class="dirty-notice" id="insp-dirty-notice">Unsaved parameter edits — click <strong>${requiresRestartNotice ? 'Apply & Restart' : 'Apply Configuration'}</strong> to execute with your changes.</div>`
    : html`<div class="dirty-notice" id="insp-dirty-notice" hidden>Unsaved parameter edits — click <strong>${requiresRestartNotice ? 'Apply & Restart' : 'Apply Configuration'}</strong> to execute with your changes.</div>`;

  const advOpen = advancedOpen ?? openAdvancedByDefault;
  const advBody = html`
    <summary>Advanced configuration <span id="advanced-count"></span></summary>
    ${fields(cfg, trialCount ?? activePreset.comparisonSuite?.trialsPerCondition ?? 3, true)}
  `;
  const advDetails = advOpen
    ? html`<details class="inspector-collapse" id="insp-advanced-details" open>${advBody}</details>`
    : html`<details class="inspector-collapse" id="insp-advanced-details">${advBody}</details>`;

  const advisoriesBlock =
    advisories.length === 0
      ? html`<div id="insp-config-advisories" role="status" aria-live="polite" hidden></div>`
      : html`<div id="insp-config-advisories" role="status" aria-live="polite">${renderConfigAdvisoriesSafeHtml(advisories)}</div>`;

  return html`
    ${
      requiresRestartNotice
        ? html`<p class="muted-note">Changing parameters below requires restarting the current experiment.</p>`
        : ''
    }
    <details class="inspector-collapse"><summary>Playback and information rules</summary>
      <p>Step advances one round. Finish runs the remaining rounds. Speed changes playback timing only. Restart clears progress using the applied settings. Apply &amp; Restart uses the edits below.</p>
      <p>Only the sender sees the target. The receiver sees the delivered symbol. Both receive the outcome after the guess. During replay the sender studies target and symbol, the receiver studies symbol and guess, and both use the recorded reward.</p>
    </details>
    <details class="inspector-collapse"><summary>Applied settings · ${activeConfig.mode === 'locked_experiment' ? 'Locked' : 'Sandbox'}</summary>
      <pre>${JSON.stringify(activeConfig, null, 2)}</pre>
    </details>
    ${dirtyDiv}
    ${fields(cfg, 1, false)}
    ${advDetails}
    ${advisoriesBlock}

    <div class="action-row" style="margin-top:6px;">
      <button type="button" class="btn-primary btn-sm" id="btn-insp-apply">
        ${requiresRestartNotice ? 'Apply & Restart' : 'Apply Configuration'}
      </button>
      <button type="button" class="btn-secondary btn-sm" id="btn-insp-reset-defaults">
        Reset Defaults
      </button>
    </div>

    <div class="action-row">
      <button type="button" class="btn-secondary btn-sm" id="btn-insp-verify">Verify Replay</button>
      ${
        activePreset.id !== 'custom_lab'
          ? html`<button type="button" class="btn-ghost btn-sm" id="btn-insp-duplicate">Open in Custom Lab</button>`
          : ''
      }
    </div>
    ${
      replayBanner.state !== 'idle'
        ? html`<div class="inline-status ${replayBanner.state === 'ok' ? 'ok' : replayBanner.state === 'err' ? 'err' : ''}">${replayBanner.text}</div>`
        : ''
    }
  `;
}

function renderConfigAdvisoriesSafeHtml(advisories: readonly ConfigAdvisory[]): SafeHtml {
  if (advisories.length === 0) return html``;
  return html`${advisories.map(
    (a) =>
      html`<div class="dirty-notice config-advisory" data-advisory-code="${a.code}" style="margin-top:6px;"><strong>Advisory:</strong> ${a.message}</div>`,
  )}`;
}

function bindConfigurationFormEvents(): void {
  const root = els.inspectorBody;
  const advanced = root.querySelector<HTMLDetailsElement>('#insp-advanced-details');
  if (!advanced) return;
  advanced.addEventListener('toggle', () => { advancedOpen = advanced.open; });
  const input = (key: keyof typeof controls) =>
    root.querySelector<HTMLInputElement | HTMLSelectElement>('#' + controls[key].id)!;
  const readForm = (): SimulationConfig => {
    const candidate = { ...activeConfig };
    for (const key of keys) {
      if (key === 'trials' || key === 'paired') continue;
      const el = input(key);
      Object.assign(candidate, { [key]: el instanceof HTMLInputElement ? el.valueAsNumber : el.value });
    }
    return candidate;
  };
  function showErrors(errors: Record<string, string>, focus = true) {
    let first: HTMLElement | undefined;
    for (const key of keys) {
      const el = input(key);
      const error = root.querySelector<HTMLElement>('#' + el.id + '-error')!;
      error.textContent = errors[key] ?? '';
      error.hidden = !errors[key];
      el.setAttribute('aria-invalid', String(!error.hidden));
      el.setAttribute('aria-describedby', el.id + '-help' +
        (key === 'condition' ? ' insp-condition-desc' : '') + (error.hidden ? '' : ' ' + error.id));
      if (!error.hidden) {
        if (controls[key].advanced && advanced) advanced.open = true;
        first ??= el;
      }
    }
    if (first && focus) {
      for (let ancestor = first.parentElement; ancestor; ancestor = ancestor.parentElement)
        if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
      first.focus();
    }
  }
  showErrors(configValidationErrors);
  const pairedInput = input('paired') as HTMLInputElement;
  pairedInput.checked = pairedSeedsEnabled;
  const trialsInput = input('trials') as HTMLInputElement;
  const replicationNote = root.querySelector<HTMLElement>('#insp-suite-trials-help')!;
  const updateReplicationNote = () => {
    replicationNote.textContent = trialsInput.valueAsNumber === 1
      ? 'One trial cannot estimate variation. Use at least two seeds.'
      : controls.trials.help;
  };
  updateReplicationNote();

  // Mark pending edits cleanly and surface live notice & regime advisories when user edits fields
  const dirtyNotice = els.inspectorBody.querySelector<HTMLElement>('#insp-dirty-notice');
  const advisoriesHost = els.inspectorBody.querySelector<HTMLElement>('#insp-config-advisories');
  const condSelect = els.inspectorBody.querySelector<HTMLSelectElement>('#insp-condition');
  const condDesc = els.inspectorBody.querySelector<HTMLElement>('#insp-condition-desc');
  condSelect?.addEventListener('change', () => {
    const cond = condSelect.value as ExperimentalCondition;
    if (condDesc) {
      condDesc.textContent = safeLabel(CONDITION_DESCRIPTIONS, cond, '');
    }
  });

  const refresh = () => {
    const candidate = readForm();
    const edits = changes(activeConfig, candidate);
    configHasPendingEdits = edits.length > 0;
    pending = configHasPendingEdits ? candidate : null;
    const count = edits.filter(e => e.advanced).length +
      Number(trialsInput.valueAsNumber !== (activePreset.comparisonSuite?.trialsPerCondition ?? 3)) +
      Number(!pairedInput.checked);
    root.querySelector('#advanced-count')!.textContent = count ? '(' + count + ' changed)' : '';
    if (dirtyNotice) {
      dirtyNotice.hidden = !configHasPendingEdits;
      dirtyNotice.textContent = 'Pending edits (applied → proposed): ' + edits.map(e =>
        e.label + ': ' + e.before + ' → ' + (Number.isNaN(e.after) ? 'missing' : e.after)).join(' · ');
    }
    if (advisoriesHost) {
      const warnings = diagnoseConfig(candidate);
      advisoriesHost.hidden = !warnings.length;
      setSafeHtml(advisoriesHost, renderConfigAdvisoriesSafeHtml(warnings));
    }
  };
  if (pending || trialCount !== undefined || !pairedSeedsEnabled) refresh();
  for (const key of keys) {
    input(key).addEventListener('input', () => {
      if (key === 'trials') {
        trialCount = trialsInput.valueAsNumber;
        updateReplicationNote();
      }
      if (key === 'paired') pairedSeedsEnabled = pairedInput.checked;
      refresh();
      if (Object.keys(configValidationErrors).length) {
        configValidationErrors = validateConfig(readForm()).errors;
        showErrors(configValidationErrors, false);
      }
    });
  }
  const validate = () => {
    const result = validateConfig(readForm());
    configValidationErrors = result.errors;
    showErrors(result.errors);
    return result;
  };

  els.inspectorBody.querySelector('#btn-insp-apply')?.addEventListener('click', () => {
    const result = validate();
    if (!result.valid || !confirmRestart()) return;
    const ok = initializeExperimentConfig(result.sanitized, true);
    if (ok) {
      renderInspector(true);
      updateTransportBar();
    }
  });

  els.inspectorBody.querySelector('#btn-insp-reset-defaults')?.addEventListener('click', () => {
    if (!confirmRestart()) return;
    trialCount = undefined;
    pairedSeedsEnabled = true;
    configValidationErrors = {};
    configHasPendingEdits = false;
    initializeExperimentConfig({ ...activePreset.config }, true);
    renderInspector(true);
    updateTransportBar();
  });

  els.inspectorBody.querySelector('#btn-insp-verify')?.addEventListener('click', () => {
    const validation = validate();
    if (!validation.valid) return;
    replayBanner = { state: 'running', text: 'Checking two independent replays…' };
    renderInspector(true);
    sendToWorker({ type: 'VERIFY_REPLAY', config: validation.sanitized });
  });

  els.inspectorBody.querySelector('#btn-insp-duplicate')?.addEventListener('click', () => {
    const validation = validate();
    if (!validation.valid || !confirmRestart()) return;
    openExperiment('custom_lab', { customConfig: validation.sanitized });
  });

  root.querySelectorAll('#btn-insp-run-suite, #btn-done-suite').forEach(button => button.addEventListener('click', () => {
    const validation = validate();
    if (!validation.valid) return;
    if (!trialsInput.value || !trialsInput.validity.valid) {
      showErrors({trials: 'Choose 1 to 25 whole trials per condition.'});
      return;
    }
    startComparisonSuite(trialsInput.valueAsNumber, pairedInput.checked, validation.sanitized);
  }));
}

function updateLiveInspectorFields(): void {
  if (!currentSnapshot || !showLiveInspectorUpdates) return;
  const snap = currentSnapshot;
  const total = snap.isComplete ? snap.globalStep : computeTotalPlannedSteps(snap.config);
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
    latestGen && (!recent || recent.generation <= latestGen.generation)
      ? `${formatPct(latestGen.evalAccuracy)} (G${latestGen.generation} test) · ${accuracy(latestGen.evalAccuracy, latestGen.chanceBaseline, latestGen.evalSampleCount)}`
      : recent
        ? `${formatPct(recent.rollingAccuracy)} (practice) · ${accuracy(recent.rollingAccuracy, 1 / snap.config.numStates, recent.step)}`
        : 'Not yet available',
  );
  setTxt('insp-live-chance', `${(100 / snap.config.numStates).toFixed(1)}%`);
  setTxt(
    'insp-live-status',
    isSuiteRunning
      ? suiteProgressText || 'Running locked suite…'
      : `${lifecycleState} · ${snap.phase.replace('_', ' ')}`,
  );

  // Refresh selected agent telemetry cleanly while running
  if (currentSelection?.kind === 'agent') {
    const selId = currentSelection.id;
    const agent = snap.agents.find((a) => a.id === selId);
    if (agent) {
      els.inspectorBody.innerHTML = renderAgentInspectorHTML(agent, snap.agents);
      els.inspectorBody
        .querySelector<HTMLSelectElement>('#agent-inspector-select')
        ?.addEventListener('change', (e) => {
          const val = (e.target as HTMLSelectElement).value;
          currentSelection = { kind: 'agent', id: val };
          viewport.setSelection({ kind: 'agent', id: val });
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
    setSafeHtml(
      els.inspectorBody,
      html`
        <div class="inspector-subsection">
          <div class="subsection-title">Scientific objective</div>
          <p class="inspector-copy">
            Investigate whether newly initialized, memory-reset agents develop different communication
            conventions after observing interaction archives left by earlier populations.
          </p>
        </div>
        <div class="inspector-subsection">
          <div class="subsection-title">Two ways to start</div>
          <p class="inspector-copy">
            Click <strong>Run the introductory demo</strong> to watch untrained agents learn from scratch,
            or click <strong>Watch fixed-policy control</strong> to see a predefined working signaling mapping first.
          </p>
        </div>
        <div class="prop-grid">
          <div class="prop-item"><span class="prop-k">Engine version</span><span class="prop-v mono">v${SOFTWARE_VERSION}</span></div>
          <div class="prop-item"><span class="prop-k">Worker status</span><span class="prop-v mono">${workerConnectionState === 'connected' && worker.getInfo().mode === 'main_thread_fallback' ? 'fallback (ready)' : workerConnectionState}</span></div>
          <div class="prop-item"><span class="prop-k">Conditions</span><span class="prop-v mono">6 protocols</span></div>
          <div class="prop-item"><span class="prop-k">Self-tests</span><span class="prop-v mono">${ALL_BROWSER_TEST_DEFS.length} checks</span></div>
        </div>
      `,
    );
    return;
  }

  if (activeView === 'culture') {
    els.inspectorKicker.textContent = 'Culture Lab';
    els.inspectorTitle.textContent = 'Reading the evidence';
    setSafeHtml(els.inspectorBody, html`
      <p class="inspector-copy">Each trial starts a fresh history. Inheritance studies use two founding senders and receivers. Intervention studies use a single pair.</p>
      <p class="inspector-copy"><strong>Inheritance compatibility</strong> averages both directions of play between founders and successors. Four equally likely targets give a 25% guessing baseline.</p>
      <p class="inspector-copy"><strong>Interventions</strong> compare each branch with its own pre-intervention accuracy. Learning pauses for every test.</p>
      <p class="inspector-copy">Each test enumerates targets, partners and tied choices. Variation across founding histories remains. Export the evidence before reloading.</p>`);
    return;
  }

  // 2. Experiments Catalog Inspector
  if (activeView === 'experiments') {
    els.inspectorKicker.textContent = 'Experiment Library';
    els.inspectorTitle.textContent = 'Selecting a Protocol';
    setSafeHtml(
      els.inspectorBody,
      html`
        <p class="inspector-copy">
          Start with <strong>Known Working Communication</strong> (fixed-policy positive control) or
          <strong>First Contact</strong> (untrained learning), then progress through ablation and archive studies.
        </p>
        <div class="inspector-subsection">
          <div class="subsection-title">Recommended sequence</div>
          <ol class="compact-log">
            <li>Known Working Communication — positive control</li>
            <li>First Contact — emergence above 25% chance</li>
            <li>Radio Silence — communication ablation</li>
            <li>Ancestral Memory — authentic archive vs. reset</li>
            <li>Shattered Archives — erasure &amp; scrambling</li>
            <li>Custom Laboratory — full researcher controls</li>
          </ol>
        </div>
      `,
    );
    return;
  }

  // 3. Help Inspector
  if (activeView === 'help') {
    els.inspectorKicker.textContent = 'Documentation';
    els.inspectorTitle.textContent = 'Quick Shortcuts';
    setSafeHtml(
      els.inspectorBody,
      html`
        <div class="prop-grid">
          <div class="prop-item"><span class="prop-k">Play / Pause</span><span class="prop-v mono">Space</span></div>
          <div class="prop-item"><span class="prop-k">Close / Deselect</span><span class="prop-v mono">Esc</span></div>
          <div class="prop-item"><span class="prop-k">Navigate</span><span class="prop-v mono">Tab</span></div>
          <div class="prop-item"><span class="prop-k">Resize panels</span><span class="prop-v">Drag edge</span></div>
        </div>
        <div class="inspector-subsection">
          <div class="subsection-title">Standalone guide</div>
          <p class="inspector-copy">
            This guide is also available in the repository as <code>docs/guide.md</code>, alongside the full
            methodology in <code>docs/methodology.md</code>.
          </p>
        </div>
      `,
    );
    return;
  }

  // 4. Self-Tests Inspector
  if (activeView === 'selftests') {
    const passCount = selfTestResults.filter((r) => r.status === 'pass').length;
    const failCount = selfTestResults.filter(
      (r) => r.status === 'fail' || r.status === 'error',
    ).length;
    els.inspectorKicker.textContent = 'Verification';
    els.inspectorTitle.textContent = 'Self-Test Summary';
    setSafeHtml(
      els.inspectorBody,
      html`
        <div class="prop-grid">
          <div class="prop-item"><span class="prop-k">Total checks</span><span class="prop-v mono">${selfTestResults.length}</span></div>
          <div class="prop-item"><span class="prop-k">Passed</span><span class="prop-v mono" style="color:var(--status-ok);">${passCount}</span></div>
          <div class="prop-item"><span class="prop-k">Failed / Error</span><span class="prop-v mono" style="color:${failCount > 0 ? 'var(--status-err)' : 'var(--text-primary)'};">${failCount}</span></div>
          <div class="prop-item"><span class="prop-k">Worker check</span><span class="prop-v">Live round-trip</span></div>
        </div>
        <p class="inspector-copy">
          Engine verification logic is shared directly with Vitest in <code>src/engine/selfTests.ts</code>,
          plus a live browser Worker Communication round-trip check.
        </p>
        <p class="muted-note">
          Passing software verification confirms implementation invariants only; it does not prove
          scientific hypotheses.
        </p>
      `,
    );
    return;
  }

  // 5. Results Library Inspector or Reopened Saved Entry
  if (activeView === 'results') {
    const entry = selectedResultId
      ? resultsStore.getById(selectedResultId)
      : resultsStore.list()[0];
    if (!entry) {
      els.inspectorKicker.textContent = 'Results';
      els.inspectorTitle.textContent = 'No Selection';
      setSafeHtml(
        els.inspectorBody,
        html`<p class="inspector-copy">Run an experiment to completion to inspect detailed findings and export data.</p>`,
      );
      return;
    }
    renderCompletedResultInspector(entry);
    return;
  }

  if (reopenedSavedEntry) {
    renderCompletedResultInspector(reopenedSavedEntry);
    return;
  }

  // 6. Active Experiment — Interaction Selected from Activity Feed
  if (currentSelection?.kind === 'interaction' && currentSnapshot) {
    els.inspectorKicker.textContent = 'Selected Interaction';
    els.inspectorTitle.textContent = `Interaction #${currentSelection.event.globalStep}`;
    els.inspectorBody.innerHTML = renderInteractionInspectorHTML(
      currentSelection.event,
      currentSnapshot.config,
    );
    return;
  }

  // 7. Active Experiment — Agent Selected
  if (currentSelection?.kind === 'agent' && currentSnapshot) {
    const selId = currentSelection.id;
    const agent =
      currentSnapshot.agents.find((a) => a.id === selId) ?? currentSnapshot.agents[0];
    if (agent) {
      els.inspectorKicker.textContent = 'Selected Agent';
      els.inspectorTitle.textContent = `${agent.id} (${agent.role === 'sender' ? 'Sender' : 'Receiver'})`;
      els.inspectorBody.innerHTML = renderAgentInspectorHTML(agent, currentSnapshot.agents);
      els.inspectorBody
        .querySelector<HTMLSelectElement>('#agent-inspector-select')
        ?.addEventListener('change', (e) => {
          const val = (e.target as HTMLSelectElement).value;
          currentSelection = { kind: 'agent', id: val };
          viewport.setSelection({ kind: 'agent', id: val });
          renderInspector(true);
        });
      return;
    }
  }

  // 8. Active Experiment — Archive Rack Selected
  if (currentSelection?.kind === 'archive' && currentSnapshot) {
    els.inspectorKicker.textContent = 'Selected Structure';
    els.inspectorTitle.textContent = 'Historical Archive';
    els.inspectorBody.innerHTML = renderArchiveInspectorHTML(currentSnapshot);
    return;
  }

  // 9. Active Experiment — Completed Results
  if (currentSnapshot && currentSnapshot.isComplete && !isSuiteRunning) {
    renderActiveCompletedInspector(currentSnapshot);
    return;
  }

  // 10. Active Experiment — Running or Paused mid-run
  if (currentSnapshot && (currentSnapshot.globalStep > 0 || isPlaying || isSuiteRunning)) {
    renderRunningExperimentInspector(currentSnapshot);
    return;
  }

  // 11. Active Experiment — Pre-execution
  renderPreRunExperimentInspector();
}

function renderPreRunExperimentInspector(): void {
  const p = activePreset;
  const isCustom = p.id === 'custom_lab';

  els.inspectorKicker.textContent = p.code;
  els.inspectorTitle.textContent = p.title;

  const suiteBtn = p.comparisonSuite
    ? isSuiteRunning
      ? html`<button type="button" class="btn-secondary full-width" id="btn-insp-run-suite" disabled>${raw(icon('compare', 14))} ${p.comparisonSuite.buttonLabel}</button>`
      : html`<button type="button" class="btn-secondary full-width" id="btn-insp-run-suite">${raw(icon('compare', 14))} ${p.comparisonSuite.buttonLabel}</button>`
    : '';

  const suiteBlock: SafeHtml | string = p.comparisonSuite
    ? html`
      <div class="inspector-subsection">
        <div class="subsection-title">Controlled comparison</div>
        <p class="muted-note">${p.comparisonSuite.description}</p>
        ${suiteBtn}
      </div>
    `
    : '';

  setSafeHtml(
    els.inspectorBody,
    html`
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

      ${suiteBlock}

      <div class="inspector-subsection">
        <div class="subsection-title">Configuration</div>
        ${buildConfigurationFormSafeHtml(activeConfig, isCustom, false)}
      </div>
    `,
  );

  bindConfigurationFormEvents();
}

function renderRunningExperimentInspector(snap: SimulationSnapshot): void {
  const locked = snap.config.mode === 'locked_experiment';
  els.inspectorKicker.textContent =
    lifecycleState === 'error'
      ? 'Error'
      : isSuiteRunning
        ? 'Locked Suite'
        : isPlaying
          ? 'Live Execution'
          : 'Paused';
  els.inspectorTitle.textContent = activePreset.title;

  const explanation =
    snap.phase === 'archive_exposure'
      ? 'Newly reset agents are observing historical archive records before live interaction begins.'
      : snap.config.agentArchitecture === 'fixed_optimal_policy'
        ? 'Fixed policy uses remainder arithmetic to map targets to symbols and symbols to guesses. Fewer symbols than targets forces collisions.'
        : 'Senders observe target states and transmit discrete symbols; receivers guess the state and both agents update Q-values from match (+1) or mismatch (0) outcomes.';

  const sandboxBlock: SafeHtml =
    !locked && !isSuiteRunning
      ? html`
        <details class="inspector-collapse">
          <summary>Sandbox interventions</summary>
          <div class="collapse-body">
            <p class="muted-note">Exploratory perturbations logged to intervention history.</p>
            <button type="button" class="btn-secondary btn-sm full-width" id="btn-sb-del">Delete 25% of archive</button>
            <button type="button" class="btn-secondary btn-sm full-width" id="btn-sb-scr">Scramble archive symbols</button>
            <button type="button" class="btn-danger btn-sm full-width" id="btn-sb-turn">Force generation turnover</button>
          </div>
        </details>
      `
      : html`<p class="muted-note">Sandbox interventions are disabled in Locked Experiment mode.</p>`;

  const configFormBlock = buildConfigurationFormSafeHtml(
    activeConfig,
    activePreset.id === 'custom_lab',
    true,
  );
  const configCollapse =
    activePreset.id === 'custom_lab' && !isPlaying
      ? html`
        <details class="inspector-collapse" open>
          <summary>Configure &amp; restart</summary>
          <div class="collapse-body">${configFormBlock}</div>
        </details>
      `
      : html`
        <details class="inspector-collapse">
          <summary>Configure &amp; restart</summary>
          <div class="collapse-body">${configFormBlock}</div>
        </details>
      `;

  setSafeHtml(
    els.inspectorBody,
    html`
      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Generation</span><span class="prop-v mono" id="insp-live-gen">—</span></div>
        <div class="prop-item"><span class="prop-k">Interactions</span><span class="prop-v mono" id="insp-live-progress">—</span></div>
        <div class="prop-item"><span class="prop-k">Coordination</span><span class="prop-v mono" id="insp-live-acc">—</span></div>
        <div class="prop-item"><span class="prop-k">Chance baseline</span><span class="prop-v mono" id="insp-live-chance">—</span></div>
        <div class="prop-item prop-full"><span class="prop-k">Lifecycle status</span><span class="prop-v" id="insp-live-status">—</span></div>
      </div>

      <p class="inspector-copy">${explanation}</p>

      <div class="inspector-subsection">
        <div class="subsection-title">Inspect objects</div>
        <div class="action-row">
          <button type="button" class="btn-secondary btn-sm" id="btn-quick-sender">Sender 0</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-quick-receiver">Receiver 0</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-quick-archive">Archive</button>
        </div>
      </div>

      ${sandboxBlock}
      ${configCollapse}
    `,
  );

  els.inspectorBody.querySelector('#btn-quick-sender')?.addEventListener('click', () => {
    const s = currentSnapshot?.agents.find((a) => a.role === 'sender');
    if (!s) return;
    currentSelection = { kind: 'agent', id: s.id };
    viewport.setSelection({ kind: 'agent', id: s.id });
    renderInspector(true);
  });

  els.inspectorBody.querySelector('#btn-quick-receiver')?.addEventListener('click', () => {
    const r = currentSnapshot?.agents.find((a) => a.role === 'receiver');
    if (!r) return;
    currentSelection = { kind: 'agent', id: r.id };
    viewport.setSelection({ kind: 'agent', id: r.id });
    renderInspector(true);
  });

  els.inspectorBody.querySelector('#btn-quick-archive')?.addEventListener('click', () => {
    currentSelection = { kind: 'archive' };
    viewport.setSelection({ kind: 'archive' });
    renderInspector(true);
  });

  els.inspectorBody.querySelector('#btn-sb-del')?.addEventListener('click', () => {
    sendToWorker({ type: 'INTERVENE_DELETE_ARCHIVE', fraction: 0.25 });
    pushActivity('Sandbox intervention: deleted 25% of archive.');
  });
  els.inspectorBody.querySelector('#btn-sb-scr')?.addEventListener('click', () => {
    sendToWorker({ type: 'INTERVENE_SCRAMBLE_ARCHIVE' });
    pushActivity('Sandbox intervention: scrambled archive symbol associations.');
  });
  els.inspectorBody.querySelector('#btn-sb-turn')?.addEventListener('click', () => {
    sendToWorker({ type: 'INTERVENE_FORCE_TURNOVER' });
    pushActivity('Sandbox intervention: forced immediate population turnover.');
  });

  bindConfigurationFormEvents();
  updateLiveInspectorFields();
}

function renderActiveCompletedInspector(snap: SimulationSnapshot): void {
  const interp = interpretCompletedRun(
    activePreset,
    snap.completedGenerations,
    snap.config.agentArchitecture,
  );
  const last = snap.completedGenerations[snap.completedGenerations.length - 1];

  els.inspectorKicker.textContent = 'Completed Experiment';
  els.inspectorTitle.textContent = activePreset.title;

  const doneConfigForm = buildConfigurationFormSafeHtml(
    activeConfig,
    activePreset.id === 'custom_lab',
    true,
  );
  const doneConfigCollapse =
    activePreset.id === 'custom_lab'
      ? html`
        <details class="inspector-collapse" open>
          <summary>Modify configuration &amp; run again</summary>
          <div class="collapse-body">${doneConfigForm}</div>
        </details>
      `
      : html`
        <details class="inspector-collapse">
          <summary>Modify configuration &amp; run again</summary>
          <div class="collapse-body">${doneConfigForm}</div>
        </details>
      `;

  setSafeHtml(
    els.inspectorBody,
    html`
      <div class="inspector-subsection">
        <div class="subsection-title">Summary findings</div>
        <blockquote class="inspector-quote"><strong>${interp.headline}</strong><br/>${interp.summary}</blockquote>
      </div>

      <div class="prop-grid">
        <div class="prop-item"><span class="prop-k">Final accuracy</span><span class="prop-v mono">${last ? formatPct(last.evalAccuracy) : '—'}</span></div>
        <div class="prop-item"><span class="prop-k">Ablated</span><span class="prop-v mono">${last ? formatPct(last.ablatedAccuracy) : '—'}</span></div>
        <div class="prop-item"><span class="prop-k">Seed</span><span class="prop-v mono">${snap.config.seed}</span></div>
        <div class="prop-item"><span class="prop-k">Condition</span><span class="prop-v">${safeLabel(CONDITION_SHORT_LABELS, snap.config.condition, 'Unknown')}</span></div>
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
          ? html`
        <button type="button" class="btn-secondary full-width" id="btn-done-suite">
          ${raw(icon('compare', 14))} ${activePreset.comparisonSuite.buttonLabel}
        </button>
      `
          : ''
      }

      <div class="inspector-subsection">
        <div class="subsection-title">Export reproducible data</div>
        ${
          snap.rawObservationsTruncated
            ? html`<div class="dirty-notice" id="export-truncation-warning" role="status" style="margin-bottom:8px;">Raw observation log truncated at 50,000 entries (${snap.rawObservationsDropped.toLocaleString()} later observations dropped). Aggregate generation metrics remain exact.</div>`
            : ''
        }
        <div class="action-row">
          <button type="button" class="btn-primary btn-sm" id="btn-done-json">${raw(icon('download', 13))} JSON</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-done-csv">${raw(icon('download', 13))} CSV</button>
          ${
            currentSuiteResult
              ? html`<button type="button" class="btn-secondary btn-sm" id="btn-done-contrasts-csv">${raw(icon('download', 13))} Contrasts CSV</button>`
              : ''
          }
        </div>
      </div>

      ${doneConfigCollapse}
    `,
  );

  els.inspectorBody.querySelector('#btn-done-json')?.addEventListener('click', () => {
    sendToWorker({ type: 'REQUEST_EXPORT', format: 'json' });
  });
  els.inspectorBody.querySelector('#btn-done-csv')?.addEventListener('click', () => {
    sendToWorker({ type: 'REQUEST_EXPORT', format: 'csv' });
  });
  els.inspectorBody.querySelector('#btn-done-contrasts-csv')?.addEventListener('click', () => {
    sendToWorker({ type: 'REQUEST_EXPORT', format: 'contrasts_csv' });
  });

  bindConfigurationFormEvents();
}

function renderCompletedResultInspector(entry: SavedResultEntry): void {
  const preset = getPresetById(entry.presetId);
  els.inspectorKicker.textContent =
    entry.kind === 'locked_suite' ? 'Locked Suite Result' : 'Saved Run';
  els.inspectorTitle.textContent = entry.experimentName;

  if (entry.kind === 'locked_suite' && entry.suiteResult) {
    const sr = entry.suiteResult;
    setSafeHtml(
      els.inspectorBody,
      html`
        <div class="prop-grid">
          <div class="prop-item"><span class="prop-k">Base seed</span><span class="prop-v mono">${sr.suiteConfig.baseSeed}</span></div>
          <div class="prop-item"><span class="prop-k">Total trials</span><span class="prop-v mono">${sr.trials.length}</span></div>
          <div class="prop-item"><span class="prop-k">Conditions</span><span class="prop-v mono">${sr.aggregates.length}</span></div>
          <div class="prop-item"><span class="prop-k">Paired seeds</span><span class="prop-v">${sr.suiteConfig.pairedSeeds ? 'Yes' : 'No'}</span></div>
        </div>
        <div class="inspector-subsection">
          <div class="subsection-title">Statistical summary</div>
          <p class="inspector-copy">
            Reports sample Mean ± 1 SD across ${sr.suiteConfig.trialsPerCondition} independent trials per condition,
            plus paired/unpaired contrasts with 95% percentile bootstrap CIs.
          </p>
        </div>
        <div class="action-row">
          <button type="button" class="btn-primary btn-sm" id="btn-saved-reopen">View saved charts</button>
        </div>
        <div class="action-row">
          <button type="button" class="btn-secondary btn-sm" id="btn-saved-json">${raw(icon('download', 13))} JSON</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-saved-csv">${raw(icon('download', 13))} CSV</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-saved-contrasts-csv">${raw(icon('download', 13))} Contrasts CSV</button>
        </div>
      `,
    );
  } else {
    const interp = interpretCompletedRun(
      preset,
      entry.generations,
      entry.config.agentArchitecture,
    );
    setSafeHtml(
      els.inspectorBody,
      html`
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
          <button type="button" class="btn-primary btn-sm" id="btn-saved-reopen">Open saved metrics</button>
        </div>
        ${
          entry.rawObservationsTruncated
            ? html`<div class="dirty-notice" id="export-truncation-warning" role="status" style="margin-top:8px;">Raw observation log was truncated at 50,000 entries (${(entry.rawObservationsDropped ?? 0).toLocaleString()} dropped).</div>`
            : ''
        }
        <div class="action-row">
          <button type="button" class="btn-secondary btn-sm" id="btn-saved-json">${raw(icon('download', 13))} JSON</button>
          <button type="button" class="btn-secondary btn-sm" id="btn-saved-csv">${raw(icon('download', 13))} CSV</button>
        </div>
      `,
    );
  }

  // Reopen ACTUALLY displays the saved entry's metrics/charts without wiping them
  els.inspectorBody.querySelector('#btn-saved-reopen')?.addEventListener('click', () => {
    activePreset = preset;
    reopenedSavedEntry = entry;
    setExperimentSubtab('results');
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

  els.inspectorBody.querySelector('#btn-saved-contrasts-csv')?.addEventListener('click', () => {
    const csv = resultsStore.exportContrastsCSV(entry);
    if (csv) {
      triggerDownload(
        `palimpsest_contrasts_${entry.presetId}_s${entry.suiteResult?.suiteConfig.baseSeed ?? entry.config.seed}.csv`,
        csv,
        'text/csv;charset=utf-8',
      );
    }
  });
}

function startComparisonSuite(trials: number, pairedSeeds: boolean, config: SimulationConfig): void {
  if (isSuiteRunning) return;
  isSuiteRunning = true;
  lifecycleState = 'running';
  suiteProgressText = 'Starting locked multi-trial suite…';
  pushActivity(`Started locked comparison suite (${trials} trials/condition).`);
  const suiteCfg = buildPresetSuiteConfig(
    activePreset,
    config,
    trials,
    undefined,
    pairedSeeds,
  );
  renderInspector(true);
  sendToWorker({ type: 'RUN_SUITE', suiteConfig: suiteCfg });
}

// ==========================================================================
// Bottom Transport Bar (strictly read-only progress)
// ==========================================================================

let lastRenderedPlayIcon: boolean | null = null;

function updateTransportBar(): void {
  const snap = currentSnapshot;
  els.transportExpName.textContent = activePreset.title;

  if (lastRenderedPlayIcon !== isPlaying) {
    lastRenderedPlayIcon = isPlaying;
    els.btnTransportPlay.innerHTML = icon(isPlaying ? 'pause' : 'play', 16);
    els.btnTransportPlay.setAttribute(
      'aria-label',
      isPlaying ? 'Pause simulation' : 'Play simulation',
    );
  }

  if (!snap) {
    els.transportExpSub.textContent = `State: ${lifecycleState}`;
    return;
  }

  const total = snap.isComplete ? snap.globalStep : computeTotalPlannedSteps(snap.config);
  const clampedStep = Math.min(snap.globalStep, total);
  const pct = total > 0 ? Math.min(100, Math.round((clampedStep / total) * 100)) : 0;

  els.transportExpSub.textContent = isSuiteRunning
    ? suiteProgressText || 'Running locked suite…'
    : `${safeLabel(CONDITION_SHORT_LABELS, snap.config.condition, 'Unknown')} · Gen ${Math.min(snap.generation + 1, snap.config.generations)}/${snap.config.generations} · Seed ${snap.config.seed}`;

  els.transportStepCurr.textContent = String(snap.globalStep);
  els.transportStepTotal.textContent = String(total);
  els.transportProgressFill.style.width = `${pct}%`;
  els.transportProgressBar.setAttribute('aria-valuenow', String(pct));

  els.btnTransportPlay.disabled = isSuiteRunning;
  els.btnTransportStep.disabled = isSuiteRunning || snap.isComplete;
  els.btnTransportNextGen.disabled = isSuiteRunning || snap.isComplete;
  els.btnTransportComplete.disabled = isSuiteRunning || snap.isComplete;
  els.btnTransportRestart.disabled = isSuiteRunning;

  const statusClass =
    lifecycleState === 'completed'
      ? 'complete'
      : lifecycleState === 'running'
        ? 'running'
        : '';
  const statusLabel =
    lifecycleState === 'error'
      ? 'Interrupted · restart to recover'
      : lifecycleState === 'completed'
        ? 'Completed'
        : lifecycleState === 'running'
          ? ({ idle: 'Starting', archive_exposure: 'Studying records', training: 'Practicing', evaluation: 'Testing with learning paused', complete: 'Completed' })[snap.phase]
          : lifecycleState === 'paused'
            ? 'Paused'
            : 'Ready';

  const status = document.getElementById('run-status')!;
  const announcement = (isSuiteRunning ? 'Running comparison' : statusLabel) +
    (worker.getInfo().mode === 'main_thread_fallback' ? ' · Compatibility mode on the main thread' : '');
  if (status.textContent !== announcement) status.textContent = announcement;
  setSafeHtml(
    els.expSubbarMeta,
    html`
      <span><span class="status-dot ${statusClass}"></span>${announcement}</span>
      <span class="mono">Gen ${Math.min(snap.generation + 1, snap.config.generations)}/${snap.config.generations}</span>
    `,
  );
}

// ==========================================================================
// Worker Error & Message Handling
// ==========================================================================

worker.onerror = (err) => {
  workerConnectionState = 'error';
  isPlaying = false;
  isSuiteRunning = false;
  isSelfTestsRunning = false;
  showErrorBanner(err.message || 'Unhandled Web Worker exception.');
};

worker.onmessageerror = () => {
  workerConnectionState = 'error';
  showErrorBanner('Worker message deserialization failed.');
};

worker.onmessage = (event: MessageEvent<WorkerToMainMessage>) => {
  const msg = event.data;
  lastWorkerMessageType = msg.type;
  lastWorkerMessageAt = new Date().toTimeString().slice(0, 8);

  switch (msg.type) {
    case 'WORKER_READY':
      workerConnectionState = 'connected';
      if (activeView === 'home') renderInspector(true);
      renderDiagnosticsIfOpen();
      break;

    case 'PONG':
      workerConnectionState = 'connected';
      renderDiagnosticsIfOpen();
      break;

    case 'SNAPSHOT': {
      isPlaying = msg.isPlaying;
      lastActiveLoopId = msg.activeLoopId;
      currentSnapshot = msg.snapshot;
      if (!msg.snapshot.isComplete) lastSavedRunKey = '';

      if (msg.snapshot.isComplete) {
        lifecycleState = 'completed';
      } else if (isPlaying) {
        lifecycleState = 'running';
      } else if (msg.snapshot.globalStep === 0) {
        lifecycleState = 'ready';
      } else {
        lifecycleState = 'paused';
      }

      viewport.applySnapshot(msg.snapshot);
      if (msg.visualEvents.length > 0) {
        viewport.enqueueVisualEvents(msg.visualEvents);
        const lastEv = msg.visualEvents[msg.visualEvents.length - 1]!;
        const speedMode = els.transportSpeed.value as SimulationSpeed;
        if (speedMode === 'slow' || speedMode === 'normal' || msg.visualEvents.length === 1) {
          pushActivity(
            `${lastEv.phase === 'archive_exposure' ? 'Archive' : `Step ${lastEv.globalStep}`}: ${lastEv.senderId} saw S${lastEv.targetState} → sent ${getSymbolGlyph(lastEv.symbol)} → ${lastEv.receiverId} guessed S${lastEv.receiverGuess} (${lastEv.success ? 'Match +1' : 'Miss 0'})`,
            lastEv,
          );
        } else {
          // Aggregate cleanly at fast/max speed so the feed stays readable
          const hits = msg.visualEvents.filter((e) => e.success).length;
          pushActivity(
            `Batch through step ${lastEv.globalStep} (sampled ${hits}/${msg.visualEvents.length} matches; latest: S${lastEv.targetState}→${getSymbolGlyph(lastEv.symbol)}→S${lastEv.receiverGuess})`,
            lastEv,
          );
        }
        updateViewportOverlays(msg.snapshot, lastEv);
      } else {
        updateViewportOverlays(msg.snapshot);
      }

      // Automatically persist completed single run into Results Library once
      if (msg.snapshot.isComplete && msg.snapshot.completedGenerations.length > 0) {
        const runKey = `${activePreset.id}:${msg.snapshot.config.seed}:${msg.snapshot.config.condition}:${msg.snapshot.globalStep}`;
        if (runKey !== lastSavedRunKey) {
          lastSavedRunKey = runKey;
          const lastGen =
            msg.snapshot.completedGenerations[msg.snapshot.completedGenerations.length - 1]!;
          pushActivity(
            `Experiment completed: frozen eval accuracy ${(lastGen.evalAccuracy * 100).toFixed(1)}% vs. ${(lastGen.chanceBaseline * 100).toFixed(1)}% chance (ablated ${(lastGen.ablatedAccuracy * 100).toFixed(1)}%).`,
          );
          resultsStore.save({
            id: newResultId('run', msg.snapshot.config.seed),
            experimentName: activePreset.title,
            presetId: activePreset.id,
            executedAtIso: new Date().toISOString(),
            executionEnvironment:
              typeof navigator !== 'undefined' ? navigator.userAgent : 'headless-node',
            kind: 'single_run',
            config: msg.snapshot.config,
            generations: msg.snapshot.completedGenerations,
            genealogy: msg.snapshot.genealogy,
            interventions: msg.snapshot.interventions,
            finalAgents: msg.snapshot.agents,
            suiteResult: null,
            rawObservationsTruncated: msg.snapshot.rawObservationsTruncated,
            rawObservationsDropped: msg.snapshot.rawObservationsDropped,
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
      renderDiagnosticsIfOpen();
      break;
    }

    case 'GENERATION_COMPLETED':
      inspectedGeneration = msg.metrics.generation;
      currentSnapshot = msg.snapshot;
      pushActivity(
        `Generation ${msg.metrics.generation} evaluated: accuracy ${(msg.metrics.evalAccuracy * 100).toFixed(1)}%, NMI ${msg.metrics.normalizedMutualInformation.toFixed(2)}, ablated ${(msg.metrics.ablatedAccuracy * 100).toFixed(1)}%.`,
      );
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
      lifecycleState = currentSnapshot?.isComplete ? 'completed' : 'ready';
      currentSuiteResult = msg.result;
      suiteProgressText = '';
      pushActivity(
        `Completed locked suite: ${msg.result.trials.length} trials across ${msg.result.aggregates.length} conditions.`,
      );
      resultsStore.save({
        id: newResultId('suite', msg.result.suiteConfig.baseSeed),
        experimentName: `${activePreset.title} (Comparison Suite)`,
        presetId: activePreset.id,
        executedAtIso: new Date().toISOString(),
        executionEnvironment:
          typeof navigator !== 'undefined' ? navigator.userAgent : 'headless-node',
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

    case 'SELF_TESTS_COMPLETE': {
      for (const r of msg.results) {
        const idx = selfTestResults.findIndex((x) => x.id === r.id);
        if (idx >= 0) selfTestResults[idx] = r;
      }
      // Run the 12th live browser Worker Communication test right after engine tests finish
      void runBrowserWorkerSelfTest().then((workerRes) => {
        const wIdx = selfTestResults.findIndex((x) => x.id === workerRes.id);
        if (wIdx >= 0) selfTestResults[wIdx] = workerRes;
        isSelfTestsRunning = false;
        if (activeView === 'selftests') renderSelfTestsView();
        renderLeftNavigation();
        renderInspector(true);
      });
      break;
    }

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
      showErrorBanner(msg.message);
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

els.btnOpenDiagnostics.addEventListener('click', () => {
  els.settingsPopover.hidden = true;
  els.btnTopSettings.setAttribute('aria-expanded', 'false');
  els.diagnosticsModal.hidden = false;
  els.btnCloseDiagnostics.focus();
  renderDiagnosticsIfOpen();
});

els.btnCloseDiagnostics.addEventListener('click', () => {
  els.diagnosticsModal.hidden = true;
  els.btnTopSettings.focus();
});

els.diagnosticsModal.addEventListener('click', (e) => {
  if (e.target === els.diagnosticsModal) {
    els.diagnosticsModal.hidden = true;
    els.btnTopSettings.focus();
  }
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
  reopenedSavedEntry = null;
  renderLeftNavigation();
  if (activeView === 'results') renderResultsLibraryView();
  renderInspector(true);
  els.settingsPopover.hidden = true;
  els.btnTopSettings.setAttribute('aria-expanded', 'false');
});

// Error Recovery Banner Actions
els.btnErrorRecover.addEventListener('click', () => {
  worker.ensureHealthy();
  clearErrorBanner();
  initializeExperimentConfig(activeConfig, true);
  renderInspector(true);
  updateTransportBar();
});

els.btnErrorDismiss.addEventListener('click', () => {
  clearErrorBanner();
});

// Activity Feed Toggle
els.btnToggleActivity.addEventListener('click', () => {
  activityFeedOpen = !activityFeedOpen;
  els.activityFeedBody.hidden = !activityFeedOpen;
  els.btnToggleActivity.setAttribute('aria-expanded', String(activityFeedOpen));
  els.activityCaret.textContent = activityFeedOpen ? 'Hide' : 'Show';
  renderActivityFeed();
  requestAnimationFrame(() => viewport.resize());
});

els.btnClearSelection.addEventListener('click', () => {
  currentSelection = null;
  viewport.setSelection(null);
  renderInspector(true);
});

document.querySelectorAll<HTMLButtonElement>('[data-dictionary]').forEach((button) => {
  button.onclick = () => {
    setExperimentSubtab('communication');
    document.getElementById('dictionary')?.querySelector('select')?.focus();
  };
});
// Experiment subtabs
document.querySelectorAll<HTMLButtonElement>('.subtab-btn').forEach((btn) => {
  btn.addEventListener('keydown', event => {
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.subtab-btn'));
    const i = tabs.indexOf(btn);
    const target = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length,
      Home: 0, End: tabs.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    tabs[target]?.focus();
    tabs[target]?.click();
  });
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
  worker.ensureHealthy();
  if (lifecycleState === 'error') {
    clearErrorBanner();
    initializeExperimentConfig(activeConfig, true);
  }
  if (isPlaying) {
    sendToWorker({ type: 'PAUSE' });
  } else {
    if (!currentSnapshot || currentSnapshot.isComplete) {
      initializeExperimentConfig(activeConfig, true);
    }
    const speed = els.transportSpeed.value as SimulationSpeed;
    sendToWorker({ type: 'PLAY', speed });
  }
});

els.btnTransportRestart.addEventListener('click', () => {
  if (isSuiteRunning || !confirmRestart()) return;
  worker.ensureHealthy();
  initializeExperimentConfig(activeConfig, true);
  renderInspector(true);
  updateTransportBar();
});

els.btnTransportStep.addEventListener('click', () => {
  if (isSuiteRunning) return;
  worker.ensureHealthy();
  if (!currentSnapshot) {
    initializeExperimentConfig(activeConfig, true);
  }
  sendToWorker({ type: 'STEP', count: 1 });
});

els.btnTransportNextGen.addEventListener('click', () => {
  if (isSuiteRunning) return;
  worker.ensureHealthy();
  if (!currentSnapshot) {
    initializeExperimentConfig(activeConfig, true);
  }
  sendToWorker({ type: 'RUN_GENERATION' });
});

els.btnTransportComplete.addEventListener('click', () => {
  if (isSuiteRunning) return;
  worker.ensureHealthy();
  if (!currentSnapshot) {
    initializeExperimentConfig(activeConfig, true);
  }
  sendToWorker({ type: 'RUN_TO_COMPLETION' });
});

els.transportSpeed.addEventListener('change', () => {
  const speed = els.transportSpeed.value as SimulationSpeed;
  sendToWorker({ type: 'SET_SPEED', speed });
});

// Surface any uncaught UI/promise errors cleanly instead of silently freezing
window.addEventListener('error', (ev) => {
  const msg = ev.message || 'Unexpected runtime error.';
  lastRecordedError = msg;
  if (activeView === 'experiment') {
    showErrorBanner(msg);
  }
  renderDiagnosticsIfOpen();
});

window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? 'Unhandled promise rejection');
  lastRecordedError = reason;
  if (activeView === 'experiment') {
    showErrorBanner(reason);
  }
  renderDiagnosticsIfOpen();
});

// Global Keyboard Shortcuts (Space: Play/Pause, Escape: Close modals/menus or deselect)
window.addEventListener('keydown', (e) => {
  const tag = (document.activeElement?.tagName ?? '').toLowerCase();
  const inForm = tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'summary';

  if (!els.diagnosticsModal.hidden && e.key === 'Tab') {
    const buttons = els.diagnosticsModal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
    return;
  }
  if (
    e.code === 'Space' &&
    !inForm &&
    activeView === 'experiment' &&
    !reopenedSavedEntry &&
    !isSuiteRunning
  ) {
    e.preventDefault();
    els.btnTransportPlay.click();
  } else if (e.key === 'Escape') {
    if (!els.diagnosticsModal.hidden) {
      els.diagnosticsModal.hidden = true;
      els.btnTopSettings.focus();
    } else if (!els.settingsPopover.hidden) {
      els.settingsPopover.hidden = true;
      els.btnTopSettings.focus();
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

// Initial boot: initialize default preset in worker & open clean Home onboarding view
els.transportSpeed.value = activePreset.defaultSpeed;
initializeExperimentConfig(activeConfig, true);
navigateToView('home');
