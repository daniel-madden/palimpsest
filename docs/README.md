# PALIMPSEST documentation

[Project home](../README.md) · [Changelog](../CHANGELOG.md)

## Run a study

| Guide | What you’ll find |
| --- | --- |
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

## Verify a change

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
