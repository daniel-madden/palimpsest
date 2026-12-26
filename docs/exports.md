# Reading PALIMPSEST exports

Use the original run JSON as the detailed record. Keep the source revision with it separately. The app records a software version but does not embed a Git commit. Check `schemaVersion` before combining files. These definitions describe schema `2.0.0`. Missing numbers appear as JSON null, empty CSV cells or dashes in the interface. Zero is a measured value.

## Reproduce a run

1. Record `softwareVersion`, `schemaVersion`, `config`, `seed`, `mode` and `agentArchitecture`. The generator uses Mulberry32 with named streams derived from the seed. Playback timing does not change the draws.
2. In Custom Laboratory, apply the same settings. Verify Replay compares two fresh runs of the entered configuration. Compare the new generation measurements with the original yourself. Export timestamps and browser descriptions can differ.
3. Check `interventionHistory` before comparing. A sandbox intervention changes the trajectory. Repeating the seed alone cannot reproduce those changes. Locked runs prevent mid-run interventions.
4. For comparisons use `suiteResult.suiteConfig` and the condition, index and derived seed of each entry in `suiteResult.trials`. Pair corresponding trial indices only when `pairedSeeds` is true. Repeating a seed adds no independent evidence.

The original JSON also includes `genealogy`, `finalAgents` and, when recording is enabled, up to 50,000 `rawObservations`. Inspect `rawObservationsTruncated` and `rawObservationsDropped` for overflow. Aggregate metrics continue to use the full run. Saved summaries omit the raw log even when the truncation flag is false. A reopened summary uses the current exporter version. Archive the original download for provenance.

## Metrics CSV

Each row describes one generation of one trial. If suite trials are present, rows come from those trials. Single runs use trial index zero. JSON uses camel case and CSV uses snake case. Scores are fractions unless stated otherwise. Multiply a difference of fractions by 100 to get percentage points.

| CSV fields | Meaning |
| --- | --- |
| `condition`, `agent_architecture`, `mode` | Inheritance rule, decision strategy and protocol. The six condition identifiers appear in the [guide](guide.md). |
| `trial_index`, `seed`, `generation` | Zero-based trial and population indices, with the actual run seed. The founder is generation zero. |
| `paired_seeds`, `suite_base_seed` | Trial matching and seed derivation for suites. Blank for single runs. |
| `num_states`, `num_symbols`, `num_senders`, `num_receivers` | Target and message vocabulary sizes and participant counts. |
| `learning_rate`, `archive_learning_rate`, `initial_q_value`, `exploration_rate` | Live and historical update weights, starting reward estimate and chance of a random practice choice. |
| `training_steps_per_gen`, `evaluation_steps_per_gen` | Configured practice and test budgets per generation. JSON `evalSampleCount` gives the observed normal test count. |
| `chance_baseline`, `eval_accuracy`, `ablated_accuracy`, `ablation_delta` | Uniform guessing probability, intact test accuracy, randomized delivery accuracy and intact minus randomized accuracy. Both tests freeze learning. |
| `training_mean_accuracy`, `learning_efficiency_auc`, `early_training_accuracy` | The first two equal average practice reward. Early accuracy uses the first fifth of practice. |
| `steps_to_criterion`, `converged` | First qualifying practice window and a separate final test threshold. Practice uses up to 50 rounds and a threshold 70% of the way from chance to 1. The final threshold uses the channel ceiling instead of 1. The plotted practice window uses up to 40 rounds. |
| `mutual_information_bits`, `symbol_entropy_bits`, `state_entropy_bits`, `normalized_mutual_information` | Association and marginal uncertainties in bits, plus a normalized association score. A sender can encode targets consistently while the receiver decodes them poorly. |
| `compatibility_with_*`, `ancestral_similarity_*`, `argmax_agreement_*` | Cross-population task accuracy, similarity of message distributions and agreement of most frequent messages. References are the parent or founder. |
| `semantic_drift_step`, `semantic_drift_cumulative`, `states_compared_*` | Mean base-2 Jensen–Shannon divergence from parent or founder and the number of targets observed by both. Cumulative drift compares directly with the founder. |
| `archive_capacity`, `archive_exposure_steps`, `archive_exposure_mode`, `archive_deletion_fraction` | Configured retention and study limits. Fixed updates can repeat records. Single pass reads each at most once. |
| `archive_record_count`, `archive_exposure_applied`, `unique_archive_records_exposed`, `archive_replay_factor` | Records retained, updates applied, distinct records used and updates per distinct record (zero if none). |

## Contrasts CSV

Each row compares `condition` minus `reference_condition` for one metric. Post-founder scores first average over successor generations within a trial. Non-converged trials remain eligible. Unavailable measurements do not count toward the comparison.

- `n` counts usable matched pairs, or the smaller usable group for unpaired results. Interactions within a trial are dependent.
- `mean_diff`, `sd_diff` and `se_diff` report the difference, spread and uncertainty of the mean. For unpaired groups the spread is the square root of the sum of sample variances.
- The stable column `cohens_dz` holds paired standardized differences or unpaired Cohen’s d using the pooled standard deviation. Zero spread can make this undefined.
- `ci95_low` and `ci95_high` are percentile bounds from 2,000 deterministic bootstrap resamples, preserving matched pairs where applicable. New runs return null bounds for fewer than two usable units. Older exports may show coincident endpoints for one trial. Treat those bounds as unavailable. Very small samples give unstable intervals. A range spanning zero leaves the direction uncertain.

CSV preserves underlying numerical values. It omits the full event history, final tables and some protocol metadata. Keep JSON alongside CSV.

---

[Project policy](../.github/CONTRIBUTING.md) · Forks are welcome. The main repository is closed to outside contributions.
