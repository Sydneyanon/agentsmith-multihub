# Brain rule H2 on real code, development measurement 1: rules (fixed before running)

**Status: DEVELOPMENT EVIDENCE.** `crytic/not-so-smart-contracts` is a public, well-known teaching repository, already **seen** and
partly **tuned** against (`eval/exposure.json`, `eval/dev/engine-baseline-nssc-1/RULES.md`). Nothing measured here is a held-out
result, a capability claim or a discovery. No sealed material is read. No AI call, no network, nothing in production.

## Question

On real code, does rule H2 (`brain-hypotheses-state/1`, schema 2 `state-conditions/1`, both committed in `0ac7d3e` before this
file) ask state-dependent, multi-step questions that the existing engines did not raise? When its question is put to the
state-sequence experiment (`X-STATE-SEQUENCE@1-experiment`), what happens?

## Exposure (stated before running)

- The author of these rules has read the run-3 README, the engine baseline result and the documented key (eight items). The author
  has **not** run H2, the schema 2 builder or the experiment on this repository, and has not listed its state conditions.
- Rule H2 and the classifier were written against six synthetic fixtures only. One classifier defect (`abi.encode(...)` counted as
  an outgoing call) was fixed before this file, found by a unit test, not by this repository.
- From memory of the public sources, the author expects state-dependent code in a few places (for example the Parity
  `WalletLibrary` initialisation, auction and crowdsale timing). This is recorded so that a hit there is not read as surprise.

## Inputs

- Sources: every `.sol` file in a clone of `crytic/not-so-smart-contracts`, refused unless HEAD is
  `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`. Paths relative to the clone root, as in run 3.
- Schema 1 and schema 2 are built **now**, with the committed builders, snapshot
  `{repository: crytic/not-so-smart-contracts, commit_sha: 020dbdb…, manifest_sha256: run 3's}`, dependencies `null`. The result
  records whether the rebuilt schema 1 hash equals run 3's stored `shared_model_sha256`. It is reported either way and changes
  nothing.
- Engine leads: frozen, from `docs/research-runs/local-real-run-3/records.json`, `step_outputs.analyze_structure.lead_keys`
  (structural analyzer) and `step_outputs.slither_scan.lead_keys` (Slither 0.11.3). No engine is re-run.
- Rule H1 hypotheses on the same rebuilt schema 1, for a Brain-internal overlap figure only.

## Matching (mechanical)

A function is identified by `(file, contract, function name)`; parameter spellings are ignored because the engines and the model
may spell types differently. The number of H2 functions whose name is overloaded in their contract is reported.

- An H2 hypothesis names two functions: the **guarded** function G (its condition's file) and the **writer** W (its write's file).
- An engine **has a lead on** a function when one of its lead keys' anchor `(facts.file, anchor.contract, anchor.function name)`
  is that function, of any class.
- Per hypothesis: `overlap_guarded` (an engine lead on G), `overlap_writer_only` (on W, not on G), `brain_only` (no engine lead on
  G or on W). The producer and classes of each overlapping lead are listed.
- `engine_only`: functions with an engine lead that no H2 hypothesis names as G or W, counted by class. Descriptive: H2 does not
  ask about most classes.
- The eight documented items (`eval/dev/engine-baseline-nssc-1/key.json`): for each, whether any H2 hypothesis names its function
  as G or W. None of the eight is in a class H2 asks about, so recall on the key is NOT MEASURED, and an item no H2 question names
  is listed, not called a miss.

## Experiment (fixed)

Every H2 hypothesis, in id order, up to the first 60 (the rest are listed as not run), is put to `runStateSequence` with the
clone's `.sol` files, G's file, G's contract, W and G, and a verified local tools image. Outcomes are taken as the experiment's
fixed rule gives them: `supported`, `not_supported`, `abstained`, `tool_failed`, `nondeterministic`. Nothing is retried, and no
rule, fixture or classifier changes between runs. A supported outcome means only that W's call changed whether G succeeds for one
of two unprivileged accounts on a freshly deployed instance. It does not mean a vulnerability.

## Predictions (written before running; no probabilities, none calibrated)

- P1: H2 generates at least one hypothesis on this repository.
- P2: more than half of the H2 hypotheses have an engine lead on G or on W (the structural analyzer flags privileged-looking open
  writes by name, as on the synthetic fixtures).
- P3: abstained plus tool_failed outcomes outnumber supported outcomes (old compiler versions, constructor arguments).
- P4: no hypothesis meets the demonstration rule below.

## Demonstration rule (fixed)

A hypothesis counts as **a state-dependent, multi-step question the Brain raised and the engines did not, tested and judged
correct on this development repository** only if all of these hold:

1. `brain_only`: neither engine has a lead, of any class, on G or on W.
2. The experiment's outcome is `supported`, the same in both forge runs, with tools verified.
3. Author review (below) judges the availability change **unintended**, citing the source lines.

Meeting it is a single development case: seen repository, author-reviewed, not independently adjudicated. It is not an
independence claim for the rule in general, not precision and not a reliability figure. Every conditional reliability cell stays
NOT MEASURED.

## Author review (after the result exists, in RESULT.md)

For every `supported` hypothesis, the author writes one of: **unintended** (the code's evident purpose, cited by line, is
contradicted by the observed change), **by design** (the code or its comments show the change is intended, cited), or **cannot
tell**. The review is labelled as the author's, written after seeing the result; it is not an adjudication and does not feed any
precision figure. `not_supported`, abstained and failed hypotheses get no review.

## Not reported, and why

- False positives and precision: no independent adjudication exists. NOT MEASURED.
- Misses: the key has no item in an H2 class. NOT MEASURED.
- Any reliability or calibration figure: one repository, seen.

## Change control

The runner is `scripts/brain-h2-nssc.ts`, committed with this file. `result.json` is written once; the runner refuses to
overwrite it. A change to these rules, the runner, rule H2, the classifier or the experiment after the result exists is a new
measurement in a new folder. This one keeps its result, whatever it is.
