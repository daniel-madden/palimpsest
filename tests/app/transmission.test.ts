/** @vitest-environment jsdom */
import { it, expect, vi } from 'vitest';
import { catalog, run } from '../../src/engine/transmission/index.ts';
import { renderTransmission, readDesign, configure } from '../../src/ui/transmission.ts';
import { renderDictionary } from '../../src/ui/dictionary.ts';
import { PalimpsestSimulation } from '../../src/engine/simulation.ts';
import { DEFAULT_CONFIG } from '../../src/engine/types.ts';
it('renders settings, all branch types and exports inspectable evidence', () => {
  const host = document.createElement('div');
  const download = vi.fn();
  for (const study of Object.keys(catalog)) {
    configure(host, study);
    const design = { ...readDesign(host, study), rounds: 50, practice: 20, trials: 2 };
    const result = run(design);
    renderTransmission(host, result, download);
    const pick = host.querySelector<HTMLSelectElement>('#tx-branch')!;
    pick.selectedIndex = 1;
    pick.dispatchEvent(new Event('change'));
    expect(host.querySelector('#tx-detail')!.textContent).toContain(result.summary[1]!.label);
    host.querySelector<HTMLButtonElement>('#cl-export')!.click();
    expect(download).toHaveBeenCalledWith(study + '.json', JSON.stringify(result), 'application/json');
  }
});
it('dictionary has keyboard-native controls and exposes no saved-summary guesses', () => {
  const host = document.createElement('div'),
    download = vi.fn(),
    open = vi.fn();
  const sim = new PalimpsestSimulation(DEFAULT_CONFIG);
  renderDictionary(host, sim.getSnapshot(), download, open);
  expect(host.textContent).toContain('Complete a generation');
  sim.runToCompletion();
  renderDictionary(host, sim.getSnapshot(), download, open);
  host.querySelector('td button')!.dispatchEvent(new Event('click'));
  expect(host.textContent).toContain('G0');
  host.querySelectorAll('button')[16]!.click();
  expect(download).toHaveBeenCalledOnce();
  renderDictionary(host, { ...sim.getSnapshot(), dictionary: undefined }, download, open);
  expect(host.textContent).toContain('Saved summaries');
});
