# LOOP-3 on real code, development measurement 2: rules (DRAFT for the owner's review)

**Status: DRAFT. Not frozen, not run, no runner exists.** The owner reviews these rules and decides the open questions (end of
file). Only then is the runner written, tested on synthetic fixtures, and committed and pushed **together with the frozen copy of
these rules** before anything is run on the selected repository. After that push neither is ever edited; amendments are new files.

**Kept apart from the selection.** The repository was chosen by the development pool (`eval/dev-pool/POOL.md`, checks S1 to S7,
`dev-pool-selection/3`, record `eval/dev-pool/pool.json`, examination 4 of 2026-12-03). The S7 compile fixes (commit `e5d9c8e`)
were made and tested on synthetic contracts only. Nothing in these rules was chosen by looking at the repository's code, and no
Brain rule, hypothesis generator, experiment or engine lead computation has been run on it.

**DEVELOPMENT EVIDENCE ONLY, whatever the result.** One public repository, reviewed only by its author. Not held out, not blind,
not a capability claim, not a reliability figure, not a discovery. LOOP-3 can never promote anything (`promotionValid` requires a
blind measurement under `eval/(heldout|blind)`). No sealed material is read. No AI call, no production, no live chain; the only
network use is the read-only clones named below.

## Selected snapshot (from `pool.json`; the runner refuses any other)

- repository `sherlock-audit/2026-07-tare` (pool half `3`, development), HEAD `abdf2a8e0ce8503e81c5b17430e00521e81a8a14`,
  tree `2ae89a6f6436bc08275d3f4ae627adbf18c6d21c`, 123 `.sol` files, `.sol` manifest sha256
  `f94ca946baeabda1c5d8f0927c7315897cdc9a7aa0dcf96001ec8d513d6f1b6a` (the LOOP-3/1 manifest definition).
- project root `tare-io__tare-contracts`; the 11 submodules at the commits listed in `pool.json` (fetched read-only); the
  runner records and pins a **dependency manifest** (same definition, over every `.sol` file of the submodules) in the frozen copy.
- **In scope: the 32 files of the README's scope section**, all production by `nonProductionReason`. The frozen copy lists the 32
  paths with their sha256. Questions, leads and matching are confined to these files. Every other `.sol` file (tests, scripts,
  submodules) is compile context only.
- Compiler: solc 0.8.33 from the verified tools image (lock `8a11093329f6…`); project settings from `foundry.toml`
  `[profile.default]`: via-IR, optimizer on with 20 runs, EVM `cancun`; remappings: the 7 declared ones first, automatic ones only
  for an undeclared context and prefix (`s7Remappings`).

## Exposure (stated before running)

- The repository's name appears in three administrative records (exempt under amendment S1-1, which also checked they hold no
  code). S7 ran the structural model builder (pass: 69 contracts, 652 functions) and Slither's compile (all 32 files). Only
  pass/fail was kept. **No detection, lead, question or experiment output exists for this repository**, and none was read.
- The contest is dated July 2026 (README last changed 2026-07-23). The author's training data ends before that month, so the
  author has no memory of this code or of its reported issues. This is a real difference from LOOP-3/1 (whose repository was
  public for years and already analysed here), but it is the author's statement and cannot be checked.
- Sherlock contests normally publish findings in a separate judging repository (presumably `sherlock-audit/2026-07-tare-judging`,
  pool half `4`). It has **not** been fetched or read. See O-4: it could give this loop its first documented key.
- Licences: BUSL-1.1 (14 sources), GPL-2.0 (14), MIT (5). The run copies no source into this repository: `result.json` holds paths,
  hashes, ids and derived records only (O-2).

## Question

On a real, recent, production code base no Brain rule has seen: (i) how H2/2 and H2/1 differ, question by question, and why;
(ii) where H2/2's questions sit against the engines' leads computed now on the same snapshot; (iii) how far the experiments reach
at @2 (or @3, O-1) against @1 on the same questions; (iv) whether lessons L1, L2, L3, L5, L6, L7, L9 and L12 helped, by the fixed
rules below; L10 reported.

## Inputs and engine leads

As in LOOP-3/1 (its "Inputs" and "Engine leads" sections apply word for word), with these changes, each forced by the snapshot:

1. **Sources** are read from git objects of the superproject and of each pinned submodule commit, never the working tree.
2. **Models** (schema 1, schema 2 by `state-conditions/1` and `/2`) are built from the 32 in-scope files only.
3. **Slither** runs on the whole project with the declared-first remappings and the project settings (`solcSettingArgs`), and its
   leads are kept only when they target an in-scope file. The structural analyzer runs on the 32 in-scope files.
4. Both apply the production filter as before. With all 32 files production, **`engine_policy_excluded` is expected to be empty**,
   so, unlike LOOP-3/1, the demonstration rule is reachable.

## Hypotheses, matching, version comparison

LOOP-3/1's sections "Hypotheses and the version comparison" and "Matching" apply unchanged (H2/1, H2/2, H1; L1, L2, L7 reasons;
categories `overlap_guarded`, `overlap_writer_only`, `engine_policy_excluded`, `brain_only`; the shared function-id parser).

## Experiments

LOOP-3/1's section applies (X-STATE-SEQUENCE and X-TWO-CALL, each question at the newer version then @1, once, 300 s per run,
nothing retried, `supported` means only an availability change on a freshly deployed instance), with the version decided by O-1.

**Known before running (not a finding):** today's @1 and @2 experiments compile the target with the snapshot's files only:
**no dependency files, no remappings and no project settings** (`compileAndAuthor` calls `compileTarget` without a context). Every
in-scope file whose import closure leaves the 32 files, or that needs via-IR to avoid "stack too deep", would abstain
`compile_failed` at both versions. The import closure of the 32 files is 65 files (S4), so most or all questions are expected to
abstain. That would make L3 and the demonstration rule unreachable by construction, the same defect as LOOP-3/1's consequence 2.

A second, smaller limit, also known now: the reach policy deploys each contract fresh with fixed constructor arguments. A contract
meant to be initialised after deployment, or used behind a proxy, is tested in its un-initialised state. Such outcomes are reported
as they come; the author review marks them.

## Lesson checks, demonstration rule, author review, not reported

LOOP-3/1's sections apply unchanged, plus:

| lesson | metric | a case exists when | helped | otherwise |
|---|---|---|---|---|
| L12 | the loop names a committed selection record whose S1 to S7 all pass (`selectionValid`) | always | the record is valid | did-not-help |

## Predictions (written before running; evaluated mechanically into `result.json`)

- P1: H2/2 asks at least one question.
- P2: both engines report at least one lead on an in-scope file.
- P3: `engine_policy_excluded` is empty.
- P4: with O-1 option A, abstained plus tool_failed outnumber graded results at every version, and the most frequent abstention
  code is `compile_failed`. With option B, at @3 graded results outnumber `compile_failed` abstentions.
- P5: no function id is unparsed (L5).
- P6: L12 is `helped`.
- No prediction is made for the number of questions, for L1, L2, L7, L9, L10, or for the demonstration rule.

## Change control

New runner `scripts/brain-loop3-2.ts` (the LOOP-3/1 runner was pushed and is never edited; the new file reuses its exported
functions), its tests on synthetic fixtures, and the frozen rules, committed together and pushed before any run. `result.json` is
written once by the runner; results are committed only on the owner's word. The run needs the owner's approval after review.

## Open questions for the owner (before the runner is written)

- **O-1 (experiment reach, the main one).** A: run today's @2/@1 unchanged and accept that most questions abstain (cheapest; tells
  us little beyond what we already know). **B (recommended):** a reach `@3` candidate that passes the snapshot's dependency files,
  the declared-first remappings and the project settings to the existing `compileTarget` context. Built and qualified on synthetic
  fixtures only (a dependency-importing target and a via-IR-only target, each with a guarded twin), never on tare, before these
  rules are frozen. Under B the comparison is @3 vs @2 vs @1 on the same questions.
- **O-2 (licence).** Is a local measurement run that stores no source within BUSL-1.1 and the project's reference-only default?
- **O-3 (scope).** Confine questions, leads and matching to the README's 32 in-scope files, as above?
- **O-4 (a documented key, after the run).** Allow, only after `result.json` is committed, a read-only fetch of the contest's
  judging repository, to build a key of its valid High and Medium issues? The matching rule would be frozen now: an issue counts as
  located by a producer when it names a function in scope and that producer has a lead or a `brain_only` question on it. This would
  give the first recall figure on unseen code; it stays development evidence (one contest, public findings). The judging repository
  is not read before then.
