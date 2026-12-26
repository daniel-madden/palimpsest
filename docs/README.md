# PALIMPSEST documentation

[Project home](../README.md) · [Changelog](CHANGELOG.md)

Daniel Madden maintains PALIMPSEST independently for experimental research. The main repository is closed to outside contributions, and the project is not for sale. You’re welcome to [fork the repository](https://github.com/daniel-madden/palimpsest/fork) for your own work. See the [project policy](../.github/CONTRIBUTING.md).

## Run a study

| Guide | What you’ll find |
| --- | --- |
| [Transmission protocols](transmission.md) | Trace a convention or compare ten new experimental designs |
| [Implementation ledger](implementation.md) | Baseline, checks, evidence, uncertainties and release checklist |
| [Visual walkthrough](walkthrough.md) | Follow a message, compare generations and try unrelated records |
| [Culture Lab](culture-lab.md) | Compare inheritance, teaching and persistent marks, then verify the exported calculations |
| [Communication and memory](interventions.md) | Test channel dependence, shared cues and interference, then audit the results |
| [User guide](guide.md) | Controls, keyboard shortcuts, experiment settings and troubleshooting |
| [Methodology](methodology.md) | Learning rules, inheritance conditions, measurements and limitations |
| [Export data dictionary](exports.md) | Reproduction steps, JSON provenance, CSV columns and uncertainty estimates |

## Find the code

The application starts in [index.html](../index.html) and [src/main.ts](../src/main.ts).

| Area | Responsibility |
| --- | --- |
| [Engine](../src/engine/) | Seeded simulation, agents, archives, metrics and exports |
| [Worker](../src/worker/) | Playback, message handling and fallback execution |
| [Interface](../src/ui/) and [styles](../src/styles/) | Configuration, interpretation, charts, help and saved results |
| [Visualization](../src/viz/) | Three.js scene and interaction rendering |

## Reproduce a study

Run the [study scripts](../tests/studies/) from the repository root with Node.js 24 and Python 3.10+. Use `npm run verify -- --sweeps` to capture the practice grid in `test-results/gap.jsonl`, resource measurements in `test-results/stress.jsonl` and the 22 custom designs, reports and summary in `test-results/transmission/exploratory/`. This command also runs the original Culture and intervention sweeps. Scenario and convention studies run separately.

| Script | Question |
| --- | --- |
| [Practice gap](../tests/studies/gap.mjs) | How do both cross-play directions change as practice per agent increases? |
| [Transmission sensitivity](../tests/studies/transmission-sweep.py) | Do controls survive absent targets, screened founders, extreme settings and changes to plot resolution? |
| [Resource checks](../tests/studies/transmission-stress.mjs) | How large are long histories, exports and work between yields? |
| [Scenario sweep](../tests/studies/scenario-sweep.mjs) | Which inheritance results hold across seeds and settings? |
| [Convention pressure](../tests/studies/convention-pressure.mjs) | What happens when two equally successful codes compete? |
| [Culture sweep](../tests/studies/culture-sweep.mjs) | How do sample selection, costs and persistent marks affect successors? |
| [Intervention sweep](../tests/studies/interventions-sweep.mjs) | How do signals, shared cues and interruptions affect a trained pair? |

### Recompute the opening example

Use Node.js 24 to reproduce [the two codes and the three-trial comparison](../README.md#one-trial-two-perfect-codes). Run in a Bash-compatible terminal from the repository root. This uses the same engine as the browser.

```sh
node --experimental-strip-types --input-type=module <<'JS'
import { getPresetById, buildPresetSuiteConfig } from './src/ui/presets.ts'
import { runLockedExperimentSuite } from './src/engine/simulation.ts'

const preset = getPresetById('ancestral_memory')
const suite = runLockedExperimentSuite(buildPresetSuiteConfig(preset, preset.config))
const pct = x => x == null ? '—' : (100 * x).toFixed(1) + '%'

for (const trial of suite.trials.filter(t => t.trialIndex === 0)) {
  console.log(trial.condition, trial.seed)
  console.table(trial.generations.slice(0, 2).map(g => ({
    generation: g.generation,
    symbols: g.senderModalSymbols.map(i => 'αβγδ'[i] ?? '—').join(' '),
    accuracy: pct(g.evalAccuracy),
    compatibility: pct(g.compatibilityWithPrev)
  })))
}
console.table(suite.aggregates.map(a => ({
  condition: a.condition,
  early: pct(a.postGenEarlyAccuracyMean),
  final: pct(a.finalEvalAccuracyMean),
  compatibility: pct(a.postGenCompatibilityPrevMean)
})))
JS
```

## Verify a change

For maintainer checks or independent forks, run these commands from the root on Linux with Node 24, Python 3.10+, Playwright and Chromium. The [project policy](../.github/CONTRIBUTING.md) applies.

```sh
npm ci
npm run verify
CHROME_PATH=/usr/bin/chromium npm run verify -- --full
npm run verify -- --sweeps
```

The first verification mode runs lint, type checks, unit tests, historical fingerprints, integrity probes and build. The second repeats those checks plus coverage and production browser tests. Leave 4173 free. The runner starts a strict preview, stops only its own process group and propagates failures. The last command runs expensive studies separately. Generated reports live in `test-results/` and `coverage/`. The [CI job](../.github/workflows/verify.yml) runs only fast checks.

### Transmission data flow

[Culture controls](../src/ui/culture.ts) → [inline worker](../src/worker/cultureWorker.ts) or cooperative fallback → [validated design and seeded histories](../src/engine/transmission/index.ts) → [paired contrasts](../src/engine/transmission/contrasts.ts) → [accessible reports](../src/ui/transmission.ts) → local JSON. [Dictionary snapshots](../src/engine/transmission/dictionary.ts) travel separately with the simulation and use [their own inspector](../src/ui/dictionary.ts). Both paths remain independent of Three.js.

Run `npm test` from the repository root for the [engine](../tests/engine/) and [application](../tests/app/) suites. Use `npm run test:watch` while editing, `npm run test:coverage` for coverage, or `npm run typecheck` for a standalone TypeScript check.

### Browser tests

The [end-to-end suite](../tests/e2e/run_e2e.py) uses Python Playwright and Chromium. Install the Python package with `python3 -m pip install playwright` in your development environment. Start a production preview from the repository root.

```sh
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

In a second terminal, set the path to your installed browser and run the suite.

```sh
CHROME_PATH=/usr/bin/chromium npm run test:e2e
```

The runner writes screenshots, downloads and a JSON report to the ignored `test-results/e2e/` directory. Set `PALIMPSEST_EVIDENCE_DIR` to retain separate runs or `PALIMPSEST_URL` to target another preview.

## Review the evidence

[Learning from strangers](learning-from-strangers.md) explains the findings. The [scenario report](verification/scenario-sweep.md) includes the expanded experiment, replay checks and three browser regressions since fixed.

The [verification summary](verification/README.md) explains the checks and their limits. The [browser report](verification/browser-report.json) records the reviewed run. The [archive](verification/archive/) preserves earlier audits, acceptance tests and example exports with their original build context.
