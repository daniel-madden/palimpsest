# Transmission protocols

Exploratory design record. Each trial is one independent simulated history with shared ancestors across branches. Primary contrasts below use paired differences across histories. The two columns in the comparison table name the reference conditions. Treat additional branches, targets and sweeps as exploratory without multiplicity correction. No confirmatory sample or real-world inference.

[Dictionary](#historical-dictionary) · [Practice](#matched-practice) · [Deletion](#the-last-word) · [False evidence](#the-false-dictionary) · [Roles](#the-interpreter) · [Mixing](#the-confluence) · [Redaction](#the-rosetta-stone) · [Incentives](#the-unequal-bargain) · [Turnover](#the-ratchet) · [Query](#come-again) · [Scalar](#before-the-alphabet)

## Five minutes in the lab

These are experimental extensions. Start the [local app](../README.md#try-it-yourself). Select **Culture Lab**, then the named button under **Experimental · Transmission**. Keep defaults, choose **Compare branches** and inspect **History** and **Branch**. Read across the comparison table before generalizing from a single history. Use **Export evidence · JSON** before changing anything. Editing clears the old result. Use **Cancel** to stop. Each example below changes one setting on a second pass. The dictionary instead uses your current main experiment.

**Reproduce any example.** Each heading gives a CLI identifier. Substitute it for `lastWord` below. Omit the first command to audit your downloaded default or custom JSON. Node 24 and Python 3.10+ suffice.

```sh
node tests/studies/transmission.mjs lastWord > /tmp/example.json
node tests/engine/replay-transmission.mjs /tmp/example.json
python3 -B tests/audit/transmission.py /tmp/example.json
```

A second argument to the first command names a JSON file of overrides, for example `{"seed":1990,"trials":4,"target":1,"symbols":5}`. The browser tests save every default example under `test-results/transmission/<identifier>.json`. [Check versions, units and failure modes](exports.md#transmission-evidence).

For a small [practice fixture](verification/matched-practice.json), the fourth archive record is followed by one repeated example. This single-history check has no standard error. Verify it directly with both commands below.

```sh
node tests/engine/replay-transmission.mjs docs/verification/matched-practice.json
python3 -B tests/audit/transmission.py docs/verification/matched-practice.json
```

## Common design

* Base seed 1988. Three histories by default. Seed i is `SeededPRNG.deriveSeed(base, 'transmission-1', i)`, starting at zero. Use the full consecutive schedule, including nonlearners. A and B use child labels A and B. The first eight comparisons use the [tabular research engine](../src/engine/transmission/core.ts). This is a separate stream schedule from Ancestral Memory. The same numerical seed across protocols does not imply the same population.
* Two agents per role, four targets and four messages by default. In 800 founding rounds, independent uniform partners use 12% exploration. Live stages draw from separate named targets, partners, send, read and channel streams. Each selected value starts at 0.5 and moves 18% toward the observed reward. Adjusting the founder frequency of target 0 distributes the remaining mass equally. Subsequent practice defaults to 200 rounds. A shared random stream does not force identical choices after branching.
* Archive is the last 80 founder interactions by default. Each opportunity normally replays one record to one agent per role, rotating by index, shuffling without replacement each pass with the replay stream. Capacity and opportunities vary independently from 0 to 400. Record identity counts distinct episodes even if values match. Zero records imply zero replay. Attempts count offered updates to enabled roles, updates require the inputs, changes count numerical changes. Live payoffs are observed reward means. Each branch starts fresh unless specified.
* For a frozen policy let S[t,m] be the weighted mean sender probability and R[m,t] the receiver equivalent. Independent role weights default to 1/role size. Disable exploration and divide mass uniformly across greedy ties (running maximum tolerance 10⁻¹²). For each target, fidelity F[t] = Σₘ S[t,m]R[m,t]. The directional score is Σₜ prior[t]F[t]. The prior is explicit, normally ¼. Every arrow starts with a sender. Use `parentIn` for parent → current and `founderOut` for current → A. Missing ancestors give null. Parent means immediate source, with A as the reference for mixtures and the pre-switch pair for the second incentive phase. The historical simulator still reports separately sampled, bidirectional averages.
* Read Before, Exposed and Practiced as initial, after inherited evidence or the control treatment, then after later practice. The primary table reports left minus right and sample SD of paired differences divided by √n. One pair has unavailable SE. Missing pairs are counted explicitly. The secondary Δ column compares incoming A after exposure to its named reference. Results are fractions unless formatted as percentages. Zero SE in a small sample cannot establish universality. Choices of many settings, tie resolution and researcher-selected examples limit inference.

## Matched practice

Does replay preserve a particular code beyond extra opportunities to learn? Compare authentic versus extra live, with unrelated and no-extra controls. Primary outcome is founder sender → descendant receiver immediately after exposure. Uniform targets and independent uniform partners during founding and later practice. Equal attempted role updates, including failures, cannot equate feedback or repeated records. Check identical initial policies and opportunity counts. A null contrast or unrelated replay doing as well weakens an ancestry interpretation. Measure again after identical live budgets.

**Try `practice`.** Set exposure to 17 and agents to 2. Expect 9 and 8 updates in each role for extra live, authentic and unrelated when records exist. Extra live cycles through partners, with a partial cycle assigned by index. Replay fixes historical actions and rewards while live agents act and receive new feedback. A record repeated 17 times still counts as one unique example. None gets no extras. Keep [Ancestral Memory](../README.md#what-if-the-records-came-from-strangers) for the unmatched historical comparison.

## Historical Dictionary

Does an association persist across replacements? Compare each sender and receiver probability against its previous and founding values. Require a unique mode in both directions above a threshold with minimum observed pair count. Uniform rows must fail. Low support can mimic loss. Count all live training events, separately showing prepared incoming archive evidence. Repeat at stricter thresholds. Recurrence is compatible with reinvention.

**Try Communication → Historical Dictionary.** Finish **Ancestral Memory**, select a symbol and change **Columns** to Targets. Set target and symbol independently to inspect a nonmodal pair. Select G1. Raise the threshold from 0.6 to 0.8. **Export dictionary** then run `node tests/engine/replay-transmission.mjs dictionary.json` with your file path. Results and Genealogy also link here. Reopened summaries have no historical tables. The [four-generation walkthrough export](verification/dictionary.json) is a separate Custom Laboratory example.

An association (t,m) is established at generation g when both corresponding modes are unique, both probabilities ≥ threshold and the live count C[t,m] ≥ minimum (3 by default). Persistence requires establishment at g−1 and g, loss a change from established to absent, and recurrence re-establishment after a gap. Insufficient support can cause apparent loss. Ambiguity here means a tied decoder maximum. Synonyms are produced messages with that target as unique decoder mode. Drift is half the L1 distance between successive sender rows. The stricter check adds 0.1 to threshold (capped at 1) and one example. First and last support use positive counts. Live production is C[t,m]/Σⱼ C[t,j], the empirical target posterior is C[t,m]/Σᵢ C[i,m]. A zero denominator gives null. Archive counts describe available prepared incoming evidence at the generation boundary, not how often it was shown.

The counterfactual panel starts fresh tabular agents using the run’s sizes, initial value and archive rate even for a fixed-policy source. One pass over the last min(80, available) outgoing records compares intact, deleting all selected pairs, equal-size random retention and empty evidence. Seeds derive from the run seed and generation under dictionary deletion and dictionary exposure. Each row reports actual opportunities. No feedback follows. This local probe never changes the running population. Snapshots retain at most 20 pages of four matrices up to 8×8 plus 80 outgoing tuples per page. Counts use every training event independently of the raw log cap.

## The Last Word

Does losing one or two targets reduce recovery relative to equal-count random deletion? Compare missing-target two-way fidelity after exposure and practice with intact and empty controls. Target 0 may be rare or absent. Match retained counts exactly even when already absent. Compare four versus five symbols. Spontaneous correct choices or retained failures can constrain choices. Recovery with empty evidence challenges an elimination interpretation.

**Try `lastWord`.** Set target 0 frequency to 0.05, then repeat with five symbols. Compare Remove one and Remove two (successor modulo four) with Random one and Random two. The random subsets take positions from a common random ranking. Here, in the dictionary probe and in filtered controls, selected rows keep their source order until the shared replay shuffle. Deleting nothing must preserve the complete trajectory. Missing recovery averages A → current and current → A fidelity over removed targets. Collateral drift averages sender total variation on the rest. Inspect successful unused symbols in the evidence. An absent target leaves the archive unchanged. Additional free labels weaken any argument for a uniquely constrained solution. There is no elimination rule.

## The False Dictionary

Does historical coordination depend on the association rather than symbol counts? Compare intact against a shuffled symbol column with identical marginals. Count unchanged symbols. Evaluate masking, swapping and randomization without updating learners. Masked messages score uniform guesses. Compare translated replay with its known inverse and filtered evidence with random equal counts. Zero reward lowers positive values. A pure relabeling can restore perfect alignment without structural understanding.

**Try `falseDictionary`.** Increase exposure while holding capacity fixed. Training edits shuffle only messages, shift each m to (m+1) mod alphabet size, or filter using historical reward. Equal-count samples use a common random ranking. Shuffle preserves column counts but can leave records unchanged or create inconsistent reward tuples. Translation alignment reads shifted sender columns and decoder rows in original order. No fitted permutation. Evaluation-only rows use the unchanged normal run and compose each decoder with uniform message delivery, a uniform guess on message 0, or a 0/1 exchange. The mask adds no observable token. Clean checkpoints remain under detail.clean.

## The Interpreter

Who remembers a code? Compare A sender-only vs receiver-only post-exposure directions with both and neither controls. Replay gates must leave excluded Q tables unchanged. Opposing sources test conflict. Experienced roles start as private copies of the trained tables and resume updating, so retention can dominate replay. Check no-replay before interpreting any advantage.

**Try `interpreter`.** Set later rounds to zero and inspect sender-only against receiver-only. Role drift averages half L1 row changes from before to post. Acquisition is first observed internal score ≥ .75, including round 0 and then 20-round checkpoints and the final partial block. Unreached is null. The two conflicts apply A and B records independently to opposite roles. Experienced means copied trained Q values, with no ongoing teacher and no replay. No inherited identity or frozen teacher is needed in this study.

## The Confluence

Do different conventions coexist in one coordinated descendant? Compare 50% shuffled vs ordered examples using the same records. Require resolved production and correct decoding for both A and B wins in one population. Compare endpoints and identical founders. Label exchange must exchange wins. Optional screening conditions on low cross-play, biasing generalization. Null or failed screening is retained and labeled. Track disputed targets after further replacement.

**Try `confluence`.** Set capacity and exposure to 100 for exact integer percentages. A shares are 100, 90, 75, 60, 51, 50, 49, 40, 25, 10 and 0. Total n is the minimum of both available counts and exposure. A receives round(n × share/100), B the remainder. Each founder supplies a prefix of its own seeded sample. The same multiset is replayed once under three orderings. Rounding can collapse adjacent shares. Later generations inherit the last practice records. Compare disputed targets using within-trial winners. Equal ancestor modes are agreements, ties unresolved, other choices or failed decoding neither. Hybrid requires at least one correct unique modal win for each side and ≥.75 internal accuracy. Minority wins count disputed wins from the smaller source, null at equality. Inspect retained wins and the all-generation hybrid flag separately.

Set Screen B to 1 to seek both incoming and outgoing scores ≤.25. Try initial B plus at most twelve derived screen candidates. The export keeps rejected seeds and the original unscreened B. Failure retains and labels the last candidate. The extra 50% control uses the original B. The identical-founder control presents A alone with both references set to A. Conditioning or accidental agreement can alter results. At most five histories and 800 practice rounds per descendant.

## The Rosetta Stone

Which fields suffice for ordinary Q updates? Compare full records to role-specific triples and no evidence. Project fresh objects in independently randomized order. Require explicit reward, with no imitation, completion or inference. Symbol-only must be invariant to target relabeling. Zero exposure or tied choices can mask an available update. Compare both directions before and after live rounds.

**Try `rosetta`.** Set later rounds to 0. Compare these exact fields (t target, m message, g guess, r reward).

| Visible fields | Sender update | Receiver update |
|---|---|---|
| tmgr | Yes | Yes |
| tmr | Yes | Unavailable |
| mgr | Unavailable | Yes |
| tm, mg, tgr, mr, m or none | Unavailable | Unavailable |

An update needs the state, the action of that role and the reward. No additional inference learner. A visible correct guess and reward would logically reveal the target, and a visible target and guess imply reward. The learner deliberately makes neither deduction. Projection excludes indexes, references and hidden fields. Audit truth stays outside the update call.

## The Unequal Bargain

Does unequal feedback affect accuracy? Compare discounted sender reward against a proportionally slower sender, with reversed roles, zero payoff, update disabled and equal pay controls. Equal scaling and changing alpha differ on failures. On targets 0 and 1 a conflicting sender earns 1 for the opposite guess while the receiver earns 1 for a correct guess. Compare continuation after switching into conflict with old evidence rescored, stale, or omitted. Accuracy changes need not imply intent. Check unchanged receiver rewards for a fixed exchange.

**Try `bargain`.** Compare (1,1), (1,.25), (.25,1), (0,1) and (1,0) with the corresponding rate multipliers. Q′ = Q + α(cr − Q) differs from Q′ = Q + cα(r − Q). Zero rate freezes the table while zero reward pulls Q toward zero. In this study the first phase trains each pair from scratch. A is a separate benchmark. Reversal switches only sender incentives after founder rounds. Rescored keeps records intact but applies the new payoff. Obsolete uses old rewards and absent gives none. Persistence tests midpoint senders with final receivers. Adaptation records the third consecutive checkpoint meeting the task threshold, a coordination proxy that need not maximize conflict payoff. Interpret the payoff columns separately.

## The Ratchet

Does repeated transmission improve fresh learners' starting accuracy relative to a frozen curriculum? Replace everyone, hold live rounds and available archive cap fixed. Compare first post-exposure vs last and three consecutive ≥75% live checkpoints. If unreachable report censoring. Probe a balanced set of founder choices and compare matched evidence in each generation. Skew, extra symbol, adjacent channel confusion and costly symbols are separate manipulations. Finite evidence, drift and reward changes may explain trajectories. Fresh starts must have no inherited updates. No heredity or selection.

**Try `ratchet`.** Raise generations to 5 including the founder. Compare frozen, fresh and transmission at the first and last successor. The cap is the minimum of actual founder records, requested capacity and practice duration. Deletion keeps floor(half). Every descendant starts with blank tables. Criterion uses three consecutive ≥.75 checkpoints spaced 20 rounds apart with a final partial block. Censor failures at practice end. The standardized probe gives fresh learners two cycles per agent over one example per target using a greedy founder message and the correct guess. This synthetic curriculum can conceal natural errors.

Skew sets P(0)=.7. Confusion advances the delivered symbol cyclically with the selected probability during practice only. Replay records the sent symbol and feedback from actual delivery. Clean testing measures acquired policy. Surplus adds one unused label to the founding code, available to successors. Cost subtracts c from sender reward on message 0. No simultaneous asymmetry manipulations. These are transmission dynamics, with no genetic mechanism.

## Come Again?

Does conditioning a query on the first message improve utility over a random query with the same expected rate? One pair learns with and without first-turn or repair records. Compare matched random, compulsory, repeat, learned and single delivery on frozen checkpoints. The sender sees target and its own first action. The receiver sees first, then optionally second message. An unused second is counterfactual for integration only. Queries cost c. Check zero information under exact repetition, never a third turn. A useful second signal alone does not establish adaptive repair.

**Try `repair`.** Raise cost from .1 to 1. First-signal Q[t,m] and second Q[t,m,j] update from task success. The receiver updates the accepted guess Q[m,g] or queried guess Q[m,j,g], plus Q[m,query] using success minus query cost. Each action can explore. No third message. Store (target, first, nullable second, guess, success). First-only replay updates the first sender and unqueried guesses. Repair-only updates query and second-turn tables. Both and Neither bracket the comparison. Final practice uses the learned protocol.

Single, compulsory, random and forced repeat are frozen interventions on the same policies, not separately trained agents. Match random query probability to the learned sender-weighted marginal on that checkpoint. Conditional rates and expected message counts are in detail.checkpoints. Composite signal (m,j) has probability P(m|t)P(j|m,t). Decode by mixing acceptance and second-turn guesses at rate q(m). A latent unused j carries no information to an accepting receiver. Extra bits equal I(target; observed transcript) − I(target; first). Gain compares to accepting immediately. Compulsory and single necessarily spend different budgets.

## Before the Alphabet

Can a noisy scalar signal support decoding after replacement? Compare intact learner against untrained, incomplete replay, noisy replay and a discretized channel. Four independently initialized sender locations and a smooth receiver supply strong structure. Measure changes in accuracy and density overlap. Uniform decoding should give 25%. Rebinning a plot must preserve training. Vary width, spread and basis count separately before interpreting any apparent grouping.

**Try `analog`.** Change plot bins only, then vary centers, width and initial spread separately. Each target starts at μ=.5+spread×(U−.5). Draw x uniformly in [max(0,μ−width),min(1,μ+width)]. Update μ toward x by .12×(reward−.25) times (x−μ), clipping to [0,1]. A receiver mixes uniformly spaced basis tables initialized at .5 using normalized Gaussian weights of the same width. Chosen guess weights move by .18×kernel weight×(reward−old). There is no target in decoding. Boundaries truncate sender support. Noisy replay adds uniform noise in ±noise before clipping. Incomplete removes target 0. Untrained skips practice too.

The four-level control quantizes evaluation at interval midpoints. Uniform guessing yields 25%. Integrate exact interval mass per 1/128 cell against midpoint greedy decoding. Report absolute discrepancy from 64 cells, not a guaranteed error bound. Plot density is cell mass divided by width of the display bin. Overlap sums minimum masses for each target pair. Boundary displacement compares sorted decision changes before and after practice, unavailable for unequal counts or no boundaries. This model supplies one location per target and smoothing by design.

## Glossary

* **History** — one seed and the shared events from which alternatives branch.
* **Policy** — probabilities of actions given the input visible to one role.
* **Prior** — probability assigned to each hidden target before a message arrives.
* **Replay** — updating values from earlier records without new feedback.
* **Cross-play** — pairing a sender from one population with a receiver from another.
* **Censored** — the available rounds ended before the criterion was observed.
* **SE** — estimated sampling variability of a mean across histories.
* **Counterfactual** — a comparison that changes an input while retaining the same starting history.

[Verification and limits](implementation.md) · [Project policy](../.github/CONTRIBUTING.md) · Independent forks welcome. No outside contributions here.
