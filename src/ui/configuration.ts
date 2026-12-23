import { CONFIG_BOUNDS } from '../engine/simulation.ts';
import { ALL_CONDITIONS, CONDITION_DESCRIPTIONS, type ExperimentalCondition, type SimulationConfig } from '../engine/types.ts';
import { controls } from './controlRegistry.ts';
import { html, safeLabel } from './safeHtml.ts';

export const conditions = Object.freeze({
  no_archive: 'Start without records',
  authentic_archive: 'Learn from genuine records',
  randomized_archive: 'Learn from scrambled symbols',
  unrelated_archive: 'Learn from another population',
  partial_deletion: 'Learn from surviving records',
  direct_state_transfer: 'Copy learned tables directly',
} satisfies Record<ExperimentalCondition, string>);

const options = {
  condition: ALL_CONDITIONS.map(c => [c, conditions[c]]),
  mode: [['sandbox','Sandbox'], ['locked_experiment','Locked Experiment']],
  agentArchitecture: [['tabular_q','Learn from rewards (Q-learning)'], ['fixed_optimal_policy','Fixed strategy (positive control)']],
  archiveExposureMode: [['fixed_updates','Fixed updates (replay)'], ['single_pass','Single pass (no replay)']],
};

type Key = keyof typeof controls;
export const keys = Object.keys(controls) as Key[];

export function fields(cfg: SimulationConfig, trials: number, advanced: boolean) {
  const values = { ...cfg, trials, paired: true };
  function field(key: Key) {
    const {id, label, help} = controls[key];
    const value = values[key];
    function input() {
      if (key === 'paired') return html`<input type="checkbox" id="${id}" checked />`;
      if (key in options) {
        return html`<select class="ui-select" id="${id}">${options[key as keyof typeof options].map(([v, title]) =>
          v === value ? html`<option selected value="${v}">${title}</option>` : html`<option value="${v}">${title}</option>`)}</select>`;
      }
      const range = key === 'seed' || key === 'trials'
        ? {min: 1, max: key === 'seed' ? 4294967295 : 25, integer: true}
        : CONFIG_BOUNDS[key as keyof typeof CONFIG_BOUNDS];
      return html`<input class="ui-input mono" type="number" id="${id}" min="${range.min}" max="${range.max}" step="${range.integer ? 1 : 'any'}" value="${value}" />`;
    }
    return html`<div class="inspector-field">
      <label class="field-label" for="${id}">${label}</label>
      ${input()}
      <small class="control-help" id="${id}-help">${help}</small>
      ${key === 'condition' ? html`<p class="muted-note" id="insp-condition-desc">${safeLabel(CONDITION_DESCRIPTIONS, cfg.condition)}</p>` : ''}
      <div class="field-error" data-error-for="${key}" id="${id}-error" hidden></div>
    </div>`;
  }
  return html`${(['World', 'History', 'Experiment'] as const).map(section => {
    const members = keys.filter(k => controls[k].section === section && controls[k].advanced === advanced);
    return members.length ? html`<fieldset class="settings-group"><legend>${section}</legend>
      <div class="field-grid-2">${members.map(field)}</div></fieldset>` : '';
  })}`;
}
