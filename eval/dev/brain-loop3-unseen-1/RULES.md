# LOOP-3 on real code, development measurement 1: rules (fixed before running)

**Status: DRAFT for the owner's review. Not run.** Written in two steps. Commit `12dece4` fixed the selection rule (the section
below, unchanged since except for this status paragraph) and was pushed before any candidate was cloned. The next commit records the
selection's outcome and fixes every other rule, together with the runner `scripts/brain-loop3.ts`, the shared function-id parser and
the runner's tests, still before anything is run on the selected repository.

**DEVELOPMENT EVIDENCE ONLY, whatever the result.** The repository is public, its material is very likely in model training data,
and this project has already run its structural analyzer over it (Exposure, below). Nothing measured here is held out, blind, a
capability claim, a reliability figure or a discovery. No sealed material is read. No AI call, no production, no live chain, and no
network except the read-only clones.

**LOOP-3 can never promote anything.** The Forge's promotion gate (`apps/api/src/brain/forge/candidates.ts`, `promotionValid`)
requires a blind measurement recorded under `eval/(heldout|blind)`; this folder is under `eval/dev/`. A lesson verdict of "helped"
here is a development observation the Forge may display. It is not a promotion, not a blind result, and it does not satisfy any item
a promotion request lists as missing.

## Selection of the repository (fixed before any clone)

Candidates, in this order:

1. `SunWeb3Sec/DeFiVulnLabs`
2. `kadenzipfel/smart-contract-vulnerabilities`
3. `sigp/solidity-security-blog`

The repository measured is the **first** candidate that meets all three criteria. Later candidates are not examined once one passes.
If none passes, LOOP-3 has no target and nothing is run.

- **(a) Clones read-only.** `git clone --filter=blob:none --no-checkout https://github.com/<owner>/<name>.git` into a scratch
  directory outside this repository, through the session's proxy. If the proxy or GitHub refuses, the refusal is recorded and the
  next candidate is taken. Only if a plain clone is refused may the session's `add_repo` tool be used, with access `read`, and then
  the plain clone is retried once.
- **(b) At least 20 `.sol` files at the default branch's HEAD.** HEAD is whatever the clone's `HEAD` resolves to (the remote default
  branch at clone time). A `.sol` file is a tree entry of `git ls-tree -r --full-tree HEAD` whose path ends in `.sol` (case
  sensitive) and whose mode is `100644` or `100755` (symbolic links `120000` and submodules `160000` are not files). No filter by
  directory, pragma or compiler: filtering by compiler would hide lesson L10.
- **(c) No file byte-identical to a `.sol` file of `crytic/not-so-smart-contracts` at
  `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`** (LOOP-1's repository). Both sides use the definition in (b). Each side's set is the
  set of sha256 digests of the files' contents (bytes only; paths and names play no part). The criterion fails if the two sets
  share any digest, the empty file included. The NSSC side comes from a fresh read-only clone of that repository checked out at that
  commit (the session may not run git in checkouts outside its own worktree).

Applying (a) to (c) means listing trees and hashing blob contents only. **Nothing in a candidate is read, opened, parsed, compiled or
analysed, and no engine, model builder or hypothesis rule is run on it**, before the runner runs under these rules.

What is recorded for the selected repository (filled in by the next commit, before the runner exists): the 40-hex HEAD commit,
the 40-hex tree of that commit, the number of `.sol` files and the **`.sol` manifest sha256**: the sha256 of the UTF-8 text made of one
line `<path>\t<sha256 of content>\n` per `.sol` file, ordered by the UTF-8 bytes of the path. The runner refuses any clone whose
HEAD, tree or manifest differs.

### Selection applied (2026-12-03, after `12dece4` was pushed)

| candidate | result |
|---|---|
| 1. `SunWeb3Sec/DeFiVulnLabs` | (a) the clone succeeded at about 16:01 UTC; no refusal; `add_repo` not used. (b) 57 `.sol` files. (c) 57 distinct content digests, none shared with the 25 `.sol` files of `crytic/not-so-smart-contracts` @ `020dbdb`. **Selected.** |
| 2. `kadenzipfel/smart-contract-vulnerabilities` | not examined (the rule stops at the first candidate that passes) |
| 3. `sigp/solidity-security-blog` | not examined |

**Selected snapshot (the runner refuses any other):**

- repository `SunWeb3Sec/DeFiVulnLabs`, default branch HEAD at clone time
- HEAD commit `f61f6ee5c3f89eb7685030647f8df19997596f8b`
- tree `fc979a47a806fb6bc7ce8d6042b015bf0ebba958`
- 57 `.sol` files
- `.sol` manifest sha256 `0793ea7fb77a19d67073a7ab3be87949bd6e31adb20db8f0fbb3a5cba7046f0d`

How it was applied: both repositories were cloned with `--filter=blob:none --no-checkout`; NSSC's side was read from its tree at
`020dbdb` (`git ls-tree` of that commit, blobs by `git cat-file`), which gives the same bytes a checkout would. Only paths, modes,
object ids and the sha256 of blob bytes were computed. No file was opened, printed or analysed. The runner is committed with the
selection's outcome, not after it, as the sentence above anticipated; nothing was run between the two.

## Exposure (stated before running)

**The selected repository is not unused by this project.** Found by searching this repository's committed files for the three
candidate names after the selection (sealed folders excluded from the search):

- `eval/hunting/controlled-reentrancy/README.md` (2026-11-27) targeted **the same commit `f61f6ee`** and records that "running the
  structural analyser over all 57 DeFiVulnLabs test files produced 56 raw findings". The structural analyzer has therefore been run
  on every file of this snapshot, and its output was read. Whether the analyzer was changed because of it was not checked here (to
  limit further exposure, that README was not read beyond the lines the search returned).
- `eval/hunting/controlled-reentrancy/EtherStore.sol` is "extracted verbatim from DeFiVulnLabs src/test/Reentrancy.sol @ f61f6ee",
  and `apps/api/src/analysis/solidity/analysis.test.ts` tests the analyzer on it: part of one file of the snapshot is a unit-test
  target of an engine measured here.
- `docs/architecture/security-knowledge-library-design.md` records that no licence was found for DeFiVulnLabs (default:
  reference-only, owner decision). This measurement copies no source into this repository; `result.json` would hold paths, hashes,
  ids and derived records. Whether a local measurement run is within "reference-only" is the owner's call (O-L below).
- No Brain rule (H1, H2/1, H2/2), no schema 2 builder and no Brain experiment has been run on it, as far as the committed records
  show. Rule H2/2 and builder `state-conditions/2` were built and qualified on synthetic fixtures only (LOOP-2).
- `kadenzipfel/smart-contract-vulnerabilities` and `sigp/solidity-security-blog` are named in no committed file.

**From the author's training-data memory (not checked against the clone; may be wrong):** DeFiVulnLabs is SunWeb3Sec's set of
Foundry demonstrations of common Solidity and DeFi bugs, about 48 types, one file per type under `src/test/`. A typical file holds a
vulnerable contract, often a fixed variant, and a `ContractTest is Test` contract whose test functions exploit it, importing
`forge-std/Test.sol` (from a `lib/` submodule, which has no `.sol` blobs in this tree). Topics the author remembers include
reentrancy and read-only reentrancy, integer overflow and unsafe casting, selfdestruct, unsafe delegatecall and storage collision,
`tx.origin`, unchecked return values, signature replay and `ecrecover`, weak randomness, visibility and uninitialised variables,
the `extcodesize` bypass, denial of service, precision loss, first-deposit share inflation, approval scams and unsafe NFT mints.
Pragmas the author remembers are `^0.8.x`. The intended bug of each file, and its exploit, are public and likely in training data.

**Consequences known before running, from the committed record and that memory (recorded so they are not read as findings):**

1. Every file is expected under `src/test/`, a directory `nonProductionReason` classifies as `test_directory`. The pipeline never
   takes a lead target from such a file, so both engines are expected to report **0 leads after the production filter**, and every
   question is expected in the category `engine_policy_excluded` (Matching), never `brain_only`. **If so, the demonstration rule
   cannot be met on this repository, by construction.** This follows from applying the owner's selection rule as written. It is
   flagged for the owner's review (O-S) and not worked around: a different repository, or a demonstration rule that matches before
   the production filter, would be the owner's amendment, made before the runner is run.
2. A file that imports `forge-std/Test.sol` cannot be compiled from the snapshot alone (no dependency stage runs, and the
   experiments pass no remapping for a target). Slither is expected to abstain per file and the experiments to abstain
   `compile_failed` on most or all questions, at @1 and @2 alike. The experiment reach @2 does not address missing imports.
3. Many files are expected to declare a contract of the same name (`ContractTest`), so the index's `Name@path.sol` form (lesson L5)
   is expected to occur.

## Question

On one repository no Brain rule has seen: (i) how do rule H2/2 (`brain-hypotheses-state/2` on builder `state-conditions/2`) and
H2/1 (`brain-hypotheses-state/1` on `state-conditions/1`) differ, question by question, and why; (ii) where do H2/2's questions sit
against the engines' leads computed now on the same snapshot; (iii) how far do the experiments reach at @2 against @1 on the same
questions; (iv) did lessons L1, L2, L3, L5, L6, L7 and L9 help on real code, by fixed rules; L10 reported.

## Inputs

- **Sources:** every `.sol` blob at the pinned HEAD, read from git's objects (`git cat-file blob`, each re-hashed to its object id;
  the working tree is never read), paths relative to the clone root; decoded as UTF-8 for the models and the engines, raw bytes for
  the compilers. The runner refuses unless HEAD, tree, file count and `.sol` manifest equal the values above.
- **Snapshot identity** given to the builders: `{repository: SunWeb3Sec/DeFiVulnLabs, commit_sha: HEAD, manifest_sha256: the .sol
  manifest}`, dependencies `null`. A pipeline run's manifest covers every acquired file, so the model hashes here differ from those a
  pipeline run would record; matching does not depend on them.
- **Models, built now with the committed builders:** schema 1 (`buildSharedModel` on `buildProtocolModel`), and schema 2 twice
  (`buildStateConditions` with builder `state-conditions/1` and with `state-conditions/2`).
- **Code:** the commit that adds the runner. The runner refuses if any tracked file differs from the checked-out commit, or if
  `apps/api/src/engine/reproduction/{registry,template-author,derive}.ts` differ from their `88031fc` bytes (sha256 pinned in the
  runner). **Tools:** the verified local tools image (`AGENTSMITH_TOOLS_ROOT`, default `~/.cache/agentsmith-tools/image`); the runner
  refuses without one. Pinned compilers today: solc 0.4.15, 0.4.26, 0.8.28, 0.8.30, not changed for this measurement (L10).

## Engine leads (computed now, by the pipeline's own step functions)

`eval/dev/engine-baseline-nssc-1` scored the stored records of a `repository_research` run (`docs/research-runs/local-real-run-3`),
whose `analyze_structure` and `slither_scan` steps produced the leads. Here the same step functions are called directly, without a
database, acquisition, challenge or reproduction round. No detector is added or removed:

- **Structural analyzer:** `computeStructuralAnalysis(sources, context)` (`analysis/solidity/pipeline.ts`) and its
  `leadIdentities`, which are the lead keys `analyze_structure` records (scheme `agentsmith-lead-key/2`).
- **Slither 0.11.3:** `runSlither` with the verified image and `SLITHER_SCAN_DEFAULTS`, then `recordSlitherLeads` (the one mapping
  from detections to leads; whole snapshot in scope; at most 1000 leads), then `leadKeysOf` with pointer source `worker_reported`,
  as `processResearchSlitherScanStep` does. The research store's two calls are served in memory (`MemoryLeadStore`: a span must name
  existing lines of a stored file; a hypothesis is identified by its claim fingerprint; a repeat with another rationale is refused).
  A Slither abstention is recorded as an abstention, never as "no findings".
- Both apply the pipeline's production-target filter (`nonProductionReason`): no lead targets a test, mock, script or archived file.
  The numbers excluded by it are recorded. **Descriptive only:** the structural analyzer's leads before that filter (the same
  analysis and citation check, identified by `identifyLead`), reported as the `unfiltered` view. Slither before the filter is NOT
  MEASURED: its filter sits inside the shared mapping, which is not modified.

## Hypotheses and the version comparison

- H2/1: `generateStateHypotheses(schema 1, schema 2 by state-conditions/1)`. H2/2: the same with `{version: 2}` on
  `state-conditions/2`. H1: `generateHypotheses(schema 1)`, for X-TWO-CALL only.
- Questions are compared by id. For each question **dropped** by H2/2, the reason is the first of: `L1`, when H2/2's own
  `not_generated` holds its note for that pair ("runs under a gate"; source **recorded note**); `L2`, when a condition of the guarded
  function that reads the variable names a declaring contract whose schema 1 role for that variable is ledger or aggregate (source
  **derived from the documents**: H2/2 records no note for this skip); otherwise `unexplained`. For each question **added** by H2/2:
  `L7`, when H2/1's `not_generated` skipped that pair as self-scoped and the version 2 document holds two or more writes of the
  variable on one line of the writer (**derived**); otherwise `unexplained`. Every difference is listed with its reason and source.

## Matching (LOOP-1's mechanical rule)

A function is `(file, contract name without the index's @path suffix, function name)`; parameters are ignored. Function ids are
parsed only by `apps/api/src/brain/function-id.ts`, a shared parser tested on `Name@path.sol` ids (lesson L5). An id it cannot read is
counted `unparsed`, never guessed, and its question is not run. For an H2 question the guarded function G's file is its condition's
(`supporting_evidence[0]`) and the writer W's is its write's (`supporting_evidence[1]`), as in LOOP-1; for H1, each function's file
in schema 1's permissions section. An engine **has a lead on** a function when one of its lead keys' `(facts.file, anchor.contract,
anchor.function name)` is that function, of any class. Categories, the first that holds:

1. `overlap_guarded`: an engine lead on G.
2. `overlap_writer_only`: a lead on W, none on G.
3. `engine_policy_excluded` (**new in LOOP-3**): no lead, and G's or W's file is non-production (`nonProductionReason`). The pipeline
   would never report a lead there, so "the engines did not raise it" says nothing about the engines.
4. `brain_only`: no lead on G or W, and both files are production.

The same categories are reported for the `unfiltered` view (structural before the filter, plus Slither), where category 3 does not
apply. There is no documented key for this repository, so key items, misses and recall are not reported.

## Experiments (fixed)

- Each experiment takes the questions of the rule it declares (`hypothesisRule`): **X-STATE-SEQUENCE@2 and @1** take every H2/2
  question; **X-TWO-CALL@2 and @1** take every H1 question. H2/1-only questions are not run. There is no cap; the order is the
  generator's.
- Input per question: all `.sol` files; the file that declares G's contract (from the program index); G's contract name without
  `@path`; and `<name>.<declaration>` for W (the first call) and for G. A question whose writer lies in another contract is not run
  (`writer_in_another_contract`). Timeout: 300 s per forge run.
- Each question runs at @2, then at @1, once. Outcomes and codes are taken as each experiment's fixed rule gives them (`supported`,
  `not_supported`, `not_applicable` for two-call, `abstained`, `tool_failed`, `nondeterministic`), with seconds. Nothing is retried,
  and no rule, fixture, classifier, policy or tool changes during the run.
- **Graded** means `supported` or `not_supported` (state-sequence), plus `not_applicable` (two-call).
- A `supported` outcome means only that the first call changed whether the guarded call succeeds for an unprivileged account on a
  freshly deployed instance under the reach policy. It does not mean a vulnerability.

## Lesson checks (verdicts fixed now, mechanical; "no case" is never "helped")

Verdicts: `helped`, `did-not-help`, `made-worse`, `no case` (the repository has no applicable case), `report only` (no fix exists to
judge). The runner computes them (`lessonVerdicts`); nothing else can set or change one.

| lesson | metric (from `lessons.ts` `check`) | a case exists when | helped | made worse | otherwise |
|---|---|---|---|---|---|
| L1 | questions whose writer's write is `caller_guarded` unknown in the version 2 document, per version | H2/1 has one | H2/2 has none, and every such H2/1 question it dropped carries the L1 note | H2/2 has more than H2/1 | did-not-help |
| L2 | questions on a variable whose declaring contract holds a ledger or aggregate role, per version | H2/1 has one | H2/2 has none | H2/2 has more | did-not-help |
| L3 | graded results @2 vs @1 on the same H2/2 questions; disagreements = questions graded at both with different outcomes | at least one H2/2 question ran | graded @2 > graded @1, and no disagreement | graded @2 < graded @1 | did-not-help |
| L5 | rows (H2/1, H2/2, H1) with an id the shared parser cannot read; rows with an id in the `Name@path` form | an `@path` id occurs, or an id is unparsed | 0 unparsed, and an `@path` id occurs | (none) | did-not-help (an unparsed id) |
| L6 | type-check exceptions in `tsconfig.frozen-runners.json` other than `scripts/brain-h2-nssc.ts` | always (a runner is frozen here) | 0 | (none) | did-not-help |
| L7 | (contract, variable, function, file, line) sites with two or more writes in version 2; total writes per version | a site exists | every site has exactly 1 write in version 1, and no site has fewer writes in version 2 than in version 1 | a site has fewer in version 2 | did-not-help |
| L9 | @2 runs (both experiments) that abstained `library_ambiguous`; runs that disambiguated a placeholder | either is non-zero | 0 `library_ambiguous`, at least one disambiguated | (none) | did-not-help |
| L10 | H2/2 questions whose @2 run abstained `compile_failed` with `no_pinned_solc` (compiler coverage is NOT fixed); every file's `selectSolc` result is reported | non-zero | (cannot be: no fix exists) | (none) | report only |
| L4 | Brain-only share of H2/2 questions | always | | | report only |

L8 (merge order) has no case: nothing is merged. L11 (type-check gate) is a process check of the preregistration commit, reported in
RESULT.md (the exit status of `npm run -s typecheck` on that commit), not by the runner.

**For L1, L2 and L7 the mechanical metric is close to true by construction**: version 2 cannot ask an L1 or L2 question, and it
records both writes on a line. "Helped" there means only that the defect occurred on unseen code and version 2 removed it. Whether
each removal or addition was right is the **author review** (below): one judgement per differing question, written after the
result and labelled as the author's. It is reported next to the verdict and **cannot change any metric or verdict**.

## Demonstration rule (fixed)

A question counts as **a state-dependent, multi-step question the Brain raised and the engines did not, tested on this repository**
only if all of these hold: (1) its category is `brain_only`; (2) its @2 outcome is `supported` with tools verified; (3) a **second
@2 run**, made by the runner after all other runs and only for such questions, gives the same outcome, code and observations, with
tools verified. The rule is evaluated for H2/2 questions (the headline) and, reported apart, for H1 questions. Even when met, it is
one **DEVELOPMENT** case: public repository, likely in training data, seen by an engine, reviewed only by its author. It is not held
out, not blind, not a capability claim, not a discovery, and not a precision figure. Every conditional reliability cell stays NOT
MEASURED.

## Predictions (written before running; no probabilities)

The runner evaluates each one mechanically into `result.json`.

- P1: H2/2 asks at least one question.
- P2: no H2/2 question is `brain_only` (Exposure, consequence 1).
- P3: both engines report 0 leads after the production filter.
- P4: at @2 and at @1, abstained plus tool_failed outnumber graded results, and the most frequent @2 abstention code is
  `compile_failed` (Exposure, consequence 2).
- P5: L3 is not `helped`.
- P6: L5 is `helped` (an `@path` id occurs and none is unparsed).
- P7: the demonstration rule is not met.
- P8: L9 is `no case`.
- P9: L1 is `no case`.
- No prediction is made for L2, L7 or L10, or for the number of questions.

## Author review (after the result exists, in RESULT.md)

- For every question H2/2 drops or adds: **right** (cite the lines that show it was right to drop or add), **wrong** (cite the
  lines), or **cannot tell**.
- For every `supported` row, of either experiment: **unintended**, **by design** or **cannot tell**, citing lines, as in LOOP-1.
- Labelled as the author's and written after seeing the result. It is not an adjudication, it feeds no precision figure, and it
  changes no metric, category or verdict.

## Not reported, and why

- False positives, precision, misses, recall: no adjudication and no documented key for this repository. NOT MEASURED.
- Slither's leads before the production filter: NOT MEASURED (above).
- Seconds of experiment time are reported; money spent is 0 (no AI call). Any reliability or calibration figure: one repository, seen.

## Change control

The runner is `scripts/brain-loop3.ts`, with the shared parser `apps/api/src/brain/function-id.ts` and the tests
`scripts/brain-loop3.test.ts`, committed with the selection's outcome. `result.json` records the sha256 of this file, the runner and
the parser. The runner type-checks under `tsconfig.json` with every flag (lesson L6) and is **not** listed in
`tsconfig.frozen-runners.json`. After that commit is pushed, these rules, the runner and the parser are never edited. An amendment is
a new file in this folder, committed before any run it affects, and says what it changes. `result.json` is written once, by the
runner, which refuses to overwrite it; results are committed only on the owner's word.

To run (only after the owner's review): `git clone https://github.com/SunWeb3Sec/DeFiVulnLabs.git <dir>`, then, from a clean
checkout of the preregistration commit, `AGENTSMITH_TOOLS_ROOT=<image> npx tsx scripts/brain-loop3.ts <dir>`.

## Open questions for the owner (before any run)

- **O-S (selection):** the rule selected a repository this project has already run its structural analyzer over, at the same commit,
  and whose files are all expected to be test files, which would make the demonstration rule unreachable (Exposure). Keep it, or
  amend the selection before running?
- **O-L (licence):** is a local measurement run within DeFiVulnLabs' "reference-only by default" status?
