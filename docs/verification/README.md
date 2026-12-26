# Guidance and interpretation audit

This review started from source revision `2600170`. The older [functional audit](archive/functional-audit.md), [adversarial review](archive/adversarial-audit.md), [test report](archive/test-report.md) and original screenshots describe earlier builds. The [current browser report](browser-report.json) and four [walkthrough images](../walkthrough.md) come from the revised production build.

## Findings and implementation

| Area | Source findings and changes |
| --- | --- |
| P0 · Guided experiments and playback | `src/ui/presets.ts` already held questions and expected observations. `src/main.ts` now exposes predictions, comparisons and limitations on the cards. Restart prompts protect unfinished runs. The inspector and feed explain outcomes using `src/ui/interpretation.ts`. Recorded examples are identified separately from live choices. |
| P1 · Configuration | `src/ui/controlRegistry.ts` registers 19 editable simulation settings and two suite options. Raw recording remains an engine flag. `src/ui/configuration.ts` renders grouped fields from the registry and uses `CONFIG_BOUNDS` from `src/engine/simulation.ts`. Invalid submissions previously rebuilt the form and lost edits. Corrections now retain values and reveal the affected field. |
| P2 · Scientific interpretation | `src/ui/inspector.ts` reports ties and alternative estimates instead of selecting the first maximum. `src/ui/research.ts` pairs the plots in `src/ui/charts.ts` with accessible data, definitions and run details. Comparison settings, seed identities and the aggregate table are in `src/main.ts`. |
| P2 · Statistical limits | `src/engine/metrics.ts` previously produced a degenerate bootstrap interval with one sample. Paired and unpaired results now retain the measured difference and return null bounds below two usable observations per group or two pairs. This intentionally changes JSON and CSV values for that case. No simulation draws, learning rules or identifiers changed. The 80% exploration and 100-round evaluation warnings are interface heuristics, not validation thresholds. |
| P2 · Information and provenance | `src/engine/simulation.ts` separates the receiver’s delivered message from the sender’s target. Archive study supplies role-specific inputs. `src/engine/observer.ts` caps raw observations and `src/ui/resultsStore.ts` saves summaries. [Export definitions](../exports.md) describe what can be reconstructed. Existing self-tests already displayed purpose, expectation, observation and status. |
| P3 · Access and safety | `src/ui/layoutPersistence.ts` already supported keyboard resizing. The change exposes dimensions to assistive technology. `index.html`, `src/main.ts`, `src/styles/lab.css` and `src/viz/WorldViewport.ts` cover navigation, reduced motion, announcements and responsive layout. `src/ui/safeHtml.ts` uses a symbol so serialized objects cannot impersonate template fragments. Production CSP remains enabled. |

## Verification

- Node 24, TypeScript check and Vite production build passed. Vite warned about the main bundle exceeding 500 kB after minification.
- Vitest passed all 90 cases across 15 files, including the original 75 and 15 new cases in `tests/app/guidance.test.ts`.
- Chromium passed E2E-01 through E2E-64 with zero page and console errors. The original 44 include the twelve in-app self-tests, fallback, errors, locked protocols and export checks. The additional 20 exercise the guidance, replay, keyboard controls, accessible tables, CSP and layout. The keyboard scenario targets named controls. It does not prove every sequential Tab stop.
- In Custom Laboratory, computed foreground/background contrast measured 7.02:1 for labels and guidance, 8.26:1 for legends, 7.04:1 for Apply and 7.69:1 for muted notes and the speed label. At 320 and 640 CSS pixels the inspector, transport and body had no horizontal overflow. These are sampled checks. Native browser zoom, assistive technology and all graphical states still need manual assessment before claiming WCAG conformity.

## Remaining limits

The app records neither a source commit nor per-choice visit counts. A replay verifies two fresh runs and cannot reconstruct arbitrary sandbox interventions. Saved summaries omit raw observations. The instrumented checks do not establish that a scientific hypothesis is true.

---

[Project policy](../../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
