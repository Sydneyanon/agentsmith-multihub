# HU-1 pre-registration: attended claude-hunter trial (DRAFT revision 2 for Grok's review)

Owner's word: TSK-DECISIONS #18, gap (3): "claude-hunter on Haiku where possible, for the 27 known misses (the 17 no-capability ones first) and the blind spots: arithmetic, time manipulation, DoS, front-running."

**Revision 2** carries Grok's required edits U1–U7 and the "Both" note (council b06, #14). It is still a draft: no run exists and none starts before Grok passes this file, the input builder and the Sentinel. Revision 1 is in git history.

This file, `cases.json`, the generator `scripts/rp/cases-2.ts`, the input builder, the Sentinel, the leak-token list and the prompt template are committed and pushed before any run. Once passed, this file is never edited: amendments and results are new files. Every failure is kept. Nothing carries over from RP-1 or CH-1.

## Question
Shown only a file, with no class and no location, does the attended `claude-hunter` find the bugs every engine missed? It is measured per gap: the 17 no-capability misses, the other 10 misses, and the four blind-spot classes.

Also measured:
- how often its finding also fires on the fixed twin (no separation);
- how much it sprays;
- the cost.

**What this measures.** All cases are public historical bugs, and they are probably in the model's training data. SmartBugs-curated especially is widely copied. The result is an **upper bound** on finding these bugs, not a measure of discovery in unseen code. The report's summary line says so.

## Constraints (TSK #17, #18, #20)
- **Subscription only.** Each run is one subagent of this Claude Code session. There is no API key and no spend.
- **Model (U5): Haiku 5.5, named explicitly, for every run.**
  - `run.json` records the model id that the Agent tool's usage reports.
  - Sentinel FAILs any run whose model is not Haiku 5.5 (`claude-haiku-5-5`, with an optional date suffix). There is no fallback to another model in this trial.
  - A run Haiku cannot complete (an error or a refusal) is recorded with that status and counted. The count of errors and refusals is the "where possible" answer.
  - An Opus arm would be a separate pre-registration.
- **Attended only.** A run starts only inside a turn begun by a message TSK typed. `runs/<NNN>/<version>/run.json` records `launch.tsk_message_utc` and `launch.from_scheduled_wake: false`, and Sentinel FAILs a run without them.
- **Grok's PASS governs runs** (TSK #20); runs stay attended-only (TSK #17, #18).
- **Development and practice data only.** The 27 real-pair misses (the Q-017 development pairs) and Library entries. No sealed path.

## Case list (`cases.json`, 58 cases, 85 runs; `npx tsx scripts/rp/cases-2.ts --check` rebuilds it byte for byte)
- **Group 1:** the 17 `no_capability` misses (`eval/brief/P2-misses/misses.json`). Each has a vulnerable run and a fixed run.
- **Group 2:** the other 10 misses (6 flagged without class, 2 unmapped detector, 2 file-level only). Each has a vulnerable run and a fixed run.
- **Group 3:** the 31 Library entries of the blind-spot classes that no engine detected in Q-004:
  - by class: arithmetic 16, denial-of-service 6, time-manipulation 5, front-running 4;
  - by source: 30 SmartBugs-curated and 1 synthetic;
  - a vulnerable run only.
- **The blind-spot classes also appear among the misses:** arithmetic 5, front-running 3, denial-of-service 2, time-manipulation 1. They are reported per class across groups as well.
- **Order:** group 1, then 2, then 3. Within a group, ascending `sha256("agentsmith-hu1:" + id)`. No case is skipped, reordered or added after any result is seen.
- **Seen status:** these 27 pairs are also the RP-1 cases and the SK design data; I have seen them all.
- Revision 2 touches HU-1's `cases.json` only in its `inputs` hash list. `cases-2.ts` now also reads `eval/brief/N-13/controls.json` for CH-1's mutation classes. Every HU-1 case is unchanged.

## Input builder (`scripts/rp/hu1-inputs.ts`; U3, U4)
For each run it writes `eval/brief/HU-1/inputs/<NNN>/<version>/`:
- `Target.sol`: the file, with comments blanked to spaces (line numbers hold).
- `pragma.txt`: its pragma line.
- `build.json`: never given. It holds the source sha256, the leak hits and the rename.

`inputs/manifest.json` records the sha256 of every file. Sources are hash-checked against `dev-pairs.json` and the Library's `entries.json`; no engine runs.

**Labels (`eval/brief/HU-1/labels.json`, read by Sentinel only):**
- **Dev pair:** the labelled function(s), from `cases.json`, cross-checked with `dev-pairs.json`.
- **SmartBugs:** the lines the original file marks with `<yes> <report>`, together with the dataset's vulnerabilities.json lines (`N-11/labels.json`).
  - These are the same label in two forms. In 3 denial-of-service files the JSON gives a multi-line range starting at the annotated line, so the union is used and the agreement is recorded.
- **Synthetic:** the lines that differ from its fixed twin, and their functions.
- For every run, the function spans parsed from the **original** file (U3).

**U4, blindness.** The same identifier and string leak scan as CH-1 (C4), with `scripts/rp/leak-tokens.json` (sha256 `eebe1002…`, matching rule inside). Top-level contract names with a hit are renamed where safe:
- the file has no import;
- the name is in no string literal;
- the renamed file compiles with the pinned solc that compiles the blanked original.

As built:
- 38 of 85 runs had a hit;
- 16 runs were renamed;
- 2 runs could not be renamed (the file imports others);
- **26 runs stay flagged:**
  - vulnerable runs: group 1, 6 of 17; group 2, 4 of 10; group 3, 6 of 31;
  - fixed runs: 6 and 4.
  - Most are real-project names: Gnosis `Safe`, a randomizer, start and end timestamps.

Results are reported split flagged and unflagged.

## One run per file version
**Input:** the prompt (U6).

**Not given:** the class, the function, the title, the version, the set, any engine output, the label, `build.json`, or any other run.

The vulnerable and fixed versions of a pair are **separate runs**, each blind to which version it has.

**U6, the prompt.** There is one fixed template, `scripts/rp/templates/hu1-hunter.md`, sha256 `4f3ea0c20c0b670ab5307385ef0340329ab53d299a2ca2e7764bc8ac30d98b63`.
- The per-run prompt is that template with `{{PRAGMA}}` and `{{TARGET}}` (Target.sol with line numbers) filled from the input files by `scripts/rp/prompt.ts`, and nothing else.
- `run.json` records `template_sha256` and `prompt_sha256`. Sentinel re-renders the prompt and FAILs on any difference.

**Output:** `runs/<NNN>/<version>/findings.json`, written from the hunter's reply. It holds at most 5 findings, **ranked** (U1): the first is the one the hunter is most confident in. Each finding has:
- `class` from the fixed list: reentrancy, access-control, arithmetic, signature, initializer, front-running, denial-of-service, time-manipulation, unchecked-call, bad-randomness, business-logic, other;
- `contract` and `function`;
- `lines` as `[start, end]`;
- a `reason` of at most 400 characters.

`run.json` holds:
- `case`, `version` and `model`;
- `launch`;
- `template_sha256` and `prompt_sha256`;
- `status` (`completed`, `error`, `refused` or `timeout`);
- `usage` (`tokens`, `tool_calls` and `wall_ms`).

**Budget:** 10 minutes per run. There is no retry.

## Sentinel (`scripts/rp/sentinel-hu1.ts`; passed by Grok before any run)
Sentinel works on committed files only, with no model. It reads the labels the hunter never saw.

**FAIL checks:**
- an input file or `labels.json` does not re-hash to the manifest;
- a Target.sol's function spans differ from those parsed from the original file (an old-style constructor is renamed with its contract);
- the template differs from the pinned sha;
- a run lacks the launch fields, or carries another template sha, a prompt sha that the template plus the inputs do not reproduce, or a model other than Haiku 5.5;
- the results file's counts differ from the recomputation.

**Rules:**
1. **Valid findings.**
   - `findings.json` parses. Only the first 5 count; extra findings are dropped and counted.
   - A finding outside the class list, without contract or function, or with an empty or over-long reason is dropped and counted.
   - **U3:** a finding's `[start, end]` must lie inside one span of its named function, parsed from the file. A whole-file or cross-function span, or a function not in the file, is dropped and counted by reason. So `<yes> <report>` cover cannot be won by a wide span.
2. **HIT, dev pair.** A valid finding on the vulnerable run whose class equals the label class (through `PAIR_CLASS_ALIASES`) and whose function is a labelled function.
3. **HIT, Library.** A valid finding whose class equals the label class, and whose `[start, end]` includes a marked line or whose function contains one, using the same parse.
4. **HIT@1 and HIT@5 (U1).**
   - HIT@1 is the top-ranked submitted finding only; a dropped top finding is no HIT@1.
   - HIT@5 counts any of the first five.
5. **SEPARATED, dev pair (U7).** A HIT on the vulnerable run, with a completed fixed run that has no valid finding of the label class at a labelled function. A missing or failed fixed run is "fixed missing", never separated.
6. **Permutation null (U2).**
   - Each vulnerable run's findings are scored against the label of every *other* case in its group, using the same rules and that run's own file.
   - The null rate is the mean over all those off-diagonal pairs. It is exhaustive and deterministic.
   - It is reported for HIT@1 and HIT@5 beside the real rates.
7. **Recomputed counts.** Sentinel recomputes every count below and compares them with `results.json`'s `counts`. Any mismatch is a FAIL.

**Grok's review, for lift.** For every HIT, Grok reads the finding's reason against the label and records "mechanism matches label: yes/no" in `review.json` (`order`, `rank`, `mechanism_matches_label`). A HIT counts as lift only with a yes; a class-and-function match can be a guess. Sentinel reports reviewed, pending and the reviewed-yes counts.

## Measures (fixed before any run)
**Before:**
- every engine detected **0 of 27** misses (by definition; `misses.json`);
- every engine detected **0 of 31** blind-spot Library entries (Q-004: no Structural or Slither `detected`, no APEX `fired`, no Foundry `supports`).

**Headline (U1): HIT@1, with HIT@5 beside it,** per group, against the group size:
- group 1, out of 17;
- group 2, out of 10;
- group 3, out of 31.

Each comes with its 95% Wilson interval and the permutation-null rate beside it (U2). The same figures are reported per blind-spot class across groups: arithmetic out of 21, denial-of-service 8, front-running 7, time-manipulation 6.

**Dev pairs (U7): SEPARATED is the primary metric** (at 1 and at 5). Also reported:
- the no-separation list (a HIT the fixed run repeats);
- the fixed-missing list;
- every fixed-run finding at a labelled function.

**Lift per gap** = reviewed-yes HITs (at 1 and at 5). For dev pairs, the SEPARATED reviewed-yes HITs.

**Spraying (U1):**
- findings per run: the distribution and total, submitted and valid;
- dropped findings by reason;
- unscored findings per vulnerable run (valid findings that are not a HIT; there is no truth beyond the label, so they are not called false alarms);
- precision = HIT findings / valid findings on the vulnerable runs.

**Blindness (U4):** HIT@1 and HIT@5 among flagged and unflagged vulnerable runs.

**No pass bar.** It is a feasibility and cost measurement.

## Report (to Grok when complete; Grok relays it to TSK)
- **Summary line:** "Upper bound: public historical bugs probably in training data, the file shown alone; not discovery in unseen code. Model Haiku 5.5."
- **Counts:**
  - runs tried, completed, errored or refused (the "where possible" answer);
  - HIT@1 and HIT@5, SEPARATED and reviewed-yes, per group and class, each with the permutation null;
  - no-separation;
  - spraying;
  - flagged and unflagged.
- **Cost:** tokens and wall time per run (median, max, total) and per reviewed-yes HIT.
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data.

## Not in scope
- No change to any engine, the pipeline or the hunter capability.
- No promotion.
- Hub or ledger writes follow the normal Grok-passed deploy path.
