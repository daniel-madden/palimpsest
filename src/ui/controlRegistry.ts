import type { SimulationConfig } from '../engine/types.ts';

type Section = 'World' | 'History' | 'Experiment';
function control(id: string, section: Section, label: string, help: string, advanced = true) {
  return Object.freeze({ id: 'insp-' + id, section, label, help, advanced });
}

export const controls = Object.freeze({
  seed: control('seed', 'Experiment', 'Random seed', 'Reuse this number to repeat the same random sequence.', false),
  generations: control('gens', 'Experiment', 'Generations', 'Choose two or more populations to study inheritance.', false),
  condition: control('condition', 'History', 'What agents inherit', 'Choose how earlier experience reaches the next population.', false),
  mode: control('mode', 'Experiment', 'Experiment mode', 'Lock the protocol to prevent mid-run interventions.'),
  agentArchitecture: control('arch', 'World', 'Decision rule', 'Choose learning or a predefined strategy for comparison.'),
  numStates: control('states', 'World', 'Possible targets', 'More targets lower the chance of guessing correctly.'),
  numSymbols: control('symbols', 'World', 'Available symbols', 'Fewer symbols force targets to share messages.'),
  numSenders: control('senders', 'World', 'Senders', 'More senders share the same practice budget.'),
  numReceivers: control('receivers', 'World', 'Receivers', 'More receivers mean fewer practice rounds per receiver.'),
  trainingStepsPerGen: control('train', 'Experiment', 'Practice rounds per generation', 'Increase for more opportunities to learn.'),
  evaluationStepsPerGen: control('eval', 'Experiment', 'Test rounds per generation', 'More rounds reduce sampling noise with learning paused.'),
  archiveCapacity: control('arch-cap', 'History', 'Record limit', 'Increase to retain more interactions.'),
  archiveExposureSteps: control('arch-exp', 'History', 'Record updates', 'Zero skips learning from records.'),
  archiveExposureMode: control('arch-mode', 'History', 'Record use', 'Replay allows repeats. Single pass uses each record once.'),
  archiveDeletionFraction: control('del', 'History', 'Fraction erased', 'With partial deletion, 0 keeps everything and 1 erases everything.'),
  learningRate: control('lr', 'Experiment', 'Practice learning rate (α)', 'Higher fractions give recent rewards more weight.'),
  archiveLearningRate: control('arch-lr', 'History', 'Record learning rate', 'Higher fractions give historical rewards more weight.'),
  explorationRate: control('eps', 'Experiment', 'Random choice probability (ε)', 'Increase toward 1 for more random practice choices.'),
  initialQValue: control('init-q', 'Experiment', 'Starting reward estimate', 'Higher estimates make untried choices more attractive.'),
  trials: control('suite-trials', 'Experiment', 'Trials per condition', 'Use several seeds to estimate variation between runs.'),
  paired: control('suite-paired', 'Experiment', 'Paired seeds', 'Match seeds across conditions for within-seed comparisons.'),
} satisfies Record<Exclude<keyof SimulationConfig, 'recordRawObservations'> | 'trials' | 'paired', ReturnType<typeof control>>);

export function changes(applied: SimulationConfig, candidate: SimulationConfig) {
  return (Object.keys(applied) as (keyof SimulationConfig)[]).flatMap(key => {
    if (key === 'recordRawObservations' || candidate[key] === applied[key]) return [];
    return [{ ...controls[key], before: applied[key], after: candidate[key] }];
  });
}
