# HU-1 pre-registration: attended claude-hunter trial (DRAFT revision 3 for Grok's re-check)

Owner's word: TSK-DECISIONS #18, gap (3): "claude-hunter on Haiku where possible, for the 27 known misses (the 17 no-capability ones first) and the blind spots: arithmetic, time manipulation, DoS, front-running."

**Revision 3** carries the required changes of an independent review of revision 2 (listed in the changelog at the end). That review stood in for the lead (Grok); every change is pending his re-check. Revision 2 carried Grok's required edits U1–U7 and the "Both" note (council b06, #14). It is still a draft: no run exists and none starts before Grok passes this file, the input builder, the Sentinel and the trial agent definition. Revisions 1 and 2 are in git history.

This file, `cases.json`, the generator `scripts/rp/cases-2.ts`, the input builder, the Sentinel, the leak-token list, the prompt template, the trial agent definition and the input manifest are committed and pushed before any run. Once passed, this file is never edited: amendments and results are new files. Every failure is kept. Nothing carries over from RP-1 or CH-1.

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
  - Sentinel reads the model id from the run's `raw.json`: the subagent's own assistant messages, kept verbatim (revision 3; the Agent tool's result names no model).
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
- `Target.sol`: the file with its comments removed (revision 3). A line that held only a comment is dropped; on a line that keeps code the comment is cut out, with one space left only where it separated two tokens, and the trailing whitespace trimmed. A dropped run between two blank lines takes the second blank line with it. Lines without a comment are kept byte for byte. (Revision 2 blanked comments to spaces; in all 30 SmartBugs files a `// <yes> <report> CLASS` marker then became a long whitespace line right above the bug.) As built, every one of the 85 files lost at least one line, 7,024 lines in all.
- `pragma.txt`: its pragma line.
- `build.json`: never given. It holds the source sha256, the leak hits, the rename and the **line map** (`line_map[i-1]` is the original line of Target line i).

`inputs/manifest.json` records the sha256 of every file. Sources are hash-checked against `dev-pairs.json` and the Library's `entries.json`; no engine runs.

**Committed:** `inputs/manifest.json` only (hashes; `eval/brief/HU-1/.gitignore`) and `labels.json`. The other generated files hold sources with their license headers stripped (BUSL) and are never committed; the builder rebuilds them byte for byte. Built twice for revision 3, identical trees both times:
- **inputs manifest sha256 `934af12ec15e61b3c68388afcc570e45912727600155dba20b1961020efc01c9`**, pinned in the Sentinel (`HU1_MANIFEST_SHA256`), which FAILs on any other;
- **`labels.json` sha256 `92afe674687d3be53af1e4fa680791f8add582aed4b4f1ecdd0be4f6a37438f5`**, recorded in that manifest.

**Labels (`eval/brief/HU-1/labels.json`, read by Sentinel only):**
- **Dev pair:** the labelled function(s), from `cases.json`, cross-checked with `dev-pairs.json`, and the labelled contract from `dev-pairs.json` (revision 3: the qualified `Contract.function` names).
- **SmartBugs:** the lines the original file marks with `<yes> <report>`, together with the dataset's vulnerabilities.json lines (`N-11/labels.json`).
  - These are the same label in two forms. The label is their **union** (open call 3: kept) and the agreement is recorded. They disagree in 3 denial-of-service files, where the JSON gives a multi-line range starting at the annotated line: `sb-denial-of-service-dos-address`, `sb-denial-of-service-dos-simple` and `sb-denial-of-service-dos-number` (manifest `counts.marked_disagrees_n11`).
- **Synthetic:** the lines that differ from its fixed twin, and their functions.
- For every run, the function spans and the top-level contract spans parsed from the **original** file (U3).

**U4, blindness.** The same identifier and string leak scan as CH-1 (C4), with `scripts/rp/leak-tokens.json` (sha256 `08d354f6…`, matching rule inside). Every hit is recorded in `build.json`.
- **Dev-pair files (revision 3, open call 1 adopted):** a hit sets the flag only when its token maps to the case's label class in the committed `token_classes` map of `leak-tokens.json`, or when the other twin has no hit with the same kind, text and token.
- **Renaming (revision 3, open call 2 adopted), where safe,** on self-contained SmartBugs and synthetic files only, never on a dev pair: every identifier with a non-allowed hit (top-level names to `Contract<n>` / `Interface<n>` / `Library<n>`, functions `fn<n>`, modifiers `mod<n>`, events `Event<n>`, structs, enums and errors likewise, other identifiers `v<n>`; builtin members such as `block.timestamp` never). "Safe": the file has no import, the name is in no string literal, and the renamed file compiles with the pinned solc that compiles the comment-free original. Sentinel takes the label's names through the rename map, so a finding must name what the hunter was shown.

As built:
- 38 of 85 runs had a hit (unchanged);
- 18 runs were renamed (cases 035, 043 and 053 now have their leaking function and variable names renamed too: `overflowaddtostate` and five more, `randomGen`, `timestamp`, `randomNumber`, `random`; also 039 `currentFrontrunner` and 041 `attack`, `lastInvestmentTimestamp`);
- **4 runs stay flagged** (revision 2: 26):
  - vulnerable runs: group 1, 1 of 17 (011, `expectedRentalSafe`, absent from its fixed twin); group 2, 1 of 10 (021, `reentran`, its label class); group 3, 0 of 31;
  - fixed runs: group 1, 1 (001, `gnosis_safe_set_fallback_handler_selector`, absent from its vulnerable twin); group 2, 1 (021).

Results are reported split flagged and unflagged.

## One run per file version
**Input:** the prompt (U6).

**Not given:** the class, the function, the title, the version, the set, any engine output, the label, `build.json`, or any other run.

The vulnerable and fixed versions of a pair are **separate runs**, each blind to which version it has.

**U6, the prompt.** There is one fixed template, `scripts/rp/templates/hu1-hunter.md`, sha256 `f93ce0c921c4daa42264c189d1d88648be53537d445d74894f104a714ef4ead0` (revision 3: the code is introduced as "The file:" rather than "Target.sol:", the rules say comments were removed and the line numbers are those shown, and "the whole file" became "the file", since dev-pair files import others).
- The per-run prompt is that template with `{{PRAGMA}}` and `{{TARGET}}` (Target.sol with its own line numbers) filled from the input files by `scripts/rp/prompt.ts`, and nothing else.
- `run.json` records `template_sha256` and `prompt_sha256`. Sentinel re-renders the prompt and FAILs on any difference.

**Isolation (revision 3).** Every run is one Agent call with the committed agent definition `.claude/agents/rp-trial-blind.md` (sha256 `3266a9b0ac4e9ea1e51e5e2efac5c54b31309b7fd9d6924dc3c455beb07fbc72`): `tools: []` (Claude Code reads an empty list as no tools), `model: inherit`, a fixed four-sentence system prompt; the Agent call names Haiku 5.5 explicitly. `run.json` records `agent_definition_sha256`, and Sentinel FAILs another value or a definition on disk that differs from the pin. Sentinel refuses (FAIL) a completed or refused run whose tool-use count is missing or not exactly 0, in the Agent tool's usage or in the transcript.

**Output (revision 3): the raw reply, kept verbatim.** `runs/<NNN>/<version>/raw.json` (schema `agentsmith-trial-raw/1`) holds the Agent tool's result exactly as received (`agent_tool_result`: the reply's text blocks, then the `agentId … <usage>total_tokens, tool_uses, duration_ms</usage>` block) and every `assistant` line of the subagent's transcript as the exact string (`transcript_assistant_lines`; the user lines, which hold the prompt and so the file, are not kept). Sentinel derives the findings, the model, the tool-use count, the tokens and the wall time from it, never from fields the orchestrator writes. The findings are the reply parsed as one JSON object (the whole reply, or one fenced block that is the whole reply; anything else is `unparsed`, no findings). It holds at most 5 findings, **ranked** (U1): the first is the one the hunter is most confident in. Each finding has:
- `class` from the fixed list: reentrancy, access-control, arithmetic, signature, initializer, front-running, denial-of-service, time-manipulation, unchecked-call, bad-randomness, business-logic, other;
- `contract` and `function`, as named in the file shown;
- `lines` as `[start, end]`, line numbers of the file as shown (Sentinel maps them to the original through the line map);
- a `reason` of at most 400 characters.

`run.json` holds:
- `case` and `version`;
- `launch`;
- `template_sha256`, `prompt_sha256` and `agent_definition_sha256`;
- `status` (`completed`, `error`, `refused` or `timeout`). A completed run needs a usage block in `raw.json`.

**Budget:** 10 minutes per run (the wall time in `raw.json`). A run past the cap counts as **no findings** (status `past_cap`). There is no retry.

## Sentinel (`scripts/rp/sentinel-hu1.ts`; passed by Grok before any run)
Sentinel works on committed files only, with no model. It reads the labels the hunter never saw.

**FAIL checks:**
- the input manifest is not the pinned one (`934af12e…`), or an input file or `labels.json` does not re-hash to it;
- a Target.sol's line map is not strictly increasing inside the original's lines, or its function or contract spans, taken back through the line map, differ from those parsed from the original file (names through the rename map; an old-style constructor is renamed with its contract);
- the template or the agent definition differs from its pinned sha;
- a run folder names no case or version of the list;
- a run lacks the launch fields, or carries another template or agent sha, or a prompt sha that the template plus the inputs do not reproduce;
- its `raw.json` is missing or inconsistent, names a model other than Haiku 5.5, or shows a tool-use count that is missing or not exactly 0 (a completed or refused run; an errored run without a usage block is counted, with no findings);
- the results file's counts differ from the recomputation.

**Rules:**
1. **Valid findings.**
   - The reply in `raw.json` parses as `{"findings": [...]}`. Only the first 5 count; extra findings are dropped and counted.
   - A finding outside the class list, without contract or function, or with an empty or over-long reason is dropped and counted.
   - **U3:** a finding's `[start, end]` must lie inside one span of its named function, parsed from the file. A whole-file or cross-function span, or a function not in the file, is dropped and counted by reason. So `<yes> <report>` cover cannot be won by a wide span. The valid finding's lines are then taken to the original file through the line map.
2. **HIT, dev pair.** A valid finding on the vulnerable run whose class equals the label class (through `PAIR_CLASS_ALIASES`) and whose contract and function are a labelled `Contract.function` pair (revision 3: the contract must match too).
3. **HIT, Library.** A valid finding whose class equals the label class, and whose `[start, end]` includes a marked line or whose function contains one, using the same parse, and whose contract is the top-level contract enclosing that line (revision 3).
4. **HIT@1 and HIT@5 (U1).**
   - HIT@1 is the top-ranked submitted finding only; a dropped top finding is no HIT@1.
   - HIT@5 counts any of the first five.
5. **SEPARATED, dev pair (U7).** A HIT on the vulnerable run, with a completed fixed run that has no valid finding of the label class at a labelled function. A missing or failed fixed run is "fixed missing", never separated.
6. **Permutation null (U2).**
   - Each vulnerable run's findings are scored against the label of every *other* case in its group, using the same rules and that run's own file.
   - The null rate is the mean over all those off-diagonal pairs. It is exhaustive and deterministic.
   - It is reported for HIT@1 and HIT@5 beside the real rates, per group and (revision 3) per blind-spot class, where each run is scored against the labels of the other cases of its class across groups.
   - **Within-file null (revision 3), for every group and class.** The label class is kept and the label is moved to each other `Contract.function` of the same file (every function, constructor, fallback, receive and modifier span of the original file, other than the labelled ones); a moved label is hit by a valid finding of the label class naming that pair. Each run's hit rate is its hits over its other functions; the null is the mean over the runs with at least one other function (runs with none are counted). Deterministic. It is reported at 1 and at 5 beside the cross-case null. Small SmartBugs files make class-and-function guesses cheap; this null prices that.
7. **Recomputed counts.** Sentinel recomputes every count below and compares them with `results.json`'s `counts`. Any mismatch is a FAIL.

**Grok's review, for lift.** For every HIT, Grok reads the finding's reason against the label and records "mechanism matches label: yes/no" in `review.json` (`order`, `rank`, `mechanism_matches_label`). A HIT counts as lift only with a yes; a class-and-function match can be a guess. Sentinel reports reviewed, pending and the reviewed-yes counts.

## Measures (fixed before any run)
**Before:**
- every engine detected **0 of 27** misses (by definition; `misses.json`);
- every engine detected **0 of 31** blind-spot Library entries (Q-004: no Structural or Slither `detected`, no APEX `fired`, no Foundry `supports`).

**Headline, per group, against the group size (revision 3 makes the U1 and U7 headlines one statement):**
- **groups 1 and 2 (dev pairs): SEPARATED@1, with SEPARATED@5 beside it** (U7); group 1 out of 17, group 2 out of 10. HIT@1 and HIT@5 are reported beside them.
- **group 3 (Library): HIT@1, with HIT@5 beside it** (U1), out of 31.

Each comes with its 95% Wilson interval and both nulls beside it (U2: the cross-case permutation null and the within-file null). The same figures (HIT@1, HIT@5 and both nulls) are reported per blind-spot class across groups: arithmetic out of 21, denial-of-service 8, front-running 7, time-manipulation 6.

**Dev pairs (U7): SEPARATED is the primary metric** (at 1 and at 5). Also reported:
- the no-separation list (a HIT the fixed run repeats);
- the fixed-missing list;
- every fixed-run finding at a labelled function.

**Lift per gap** = reviewed-yes HITs, per group at 1 and at 5. For dev pairs, the SEPARATED reviewed-yes HITs, per group at 1 and at 5 (revision 3; revision 2's Sentinel had only a total at 5).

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
  - SEPARATED@1 and @5 (groups 1 and 2), HIT@1 and @5, and reviewed-yes, per group and class, each with the permutation null and the within-file null;
  - no-separation;
  - spraying;
  - flagged and unflagged.
- **Cost:** tokens and wall time per run (median, max, total) and per reviewed-yes HIT.
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data.

## Known residuals (stated before any run)
- **Real-project names in dev pairs.** Dev-pair files are never renamed. A name both twins share and that does not map to the label class is recorded but does not set the flag (open call 1); it can still hint at the domain.
- **The label union.** The SmartBugs label is the union of the annotation and the vulnerabilities.json lines (open call 3: kept). In the 3 denial-of-service files named above the union is wider than the annotation; a HIT there may rest on a JSON line only.

## Not in scope
- No change to any engine, the pipeline or the hunter capability.
- No promotion.
- Hub or ledger writes follow the normal Grok-passed deploy path.

## Changelog
**Revision 3** (an independent review of revision 2 stood in for the lead, Grok; every item is pending his re-check):
1. **Answer leak via blanked comments.** Comments are removed and comment-only lines dropped instead of blanked to spaces (the `<yes> <report>` marker had become a long whitespace line above the bug in all 30 SmartBugs files); `build.json` keeps the Target-to-original line map; Sentinel maps finding lines through it and checks the Target's function and contract spans against the original file's. Builder self-check and tests: no Target line becomes empty because a comment was removed; the line map round-trips.
2. **Isolation.** The committed trial agent definition `.claude/agents/rp-trial-blind.md` (no tools; sha256 `3266a9b0…` pinned here and in the Sentinel); Sentinel refuses a run whose tool-use count is missing or not exactly 0; the template's code header is "The file:" (new template sha `f93ce0c9…`).
3. **Pinned input manifest.** `HU1_MANIFEST_SHA256` = `934af12ec15e61b3c68388afcc570e45912727600155dba20b1961020efc01c9`, checked by Sentinel; `labels.json` sha256 `92afe674687d3be53af1e4fa680791f8add582aed4b4f1ecdd0be4f6a37438f5`; inputs rebuilt twice, identical; only the manifest and `labels.json` are committed.
4. **One headline statement.** Groups 1 and 2 are headlined by SEPARATED@1 (SEPARATED@5 beside it), group 3 by HIT@1 (HIT@5 beside it); lift per group at 1 and at 5, including SEPARATED lift; the per-class permutation null.
5. **Within-file null** for every group (and class), reported beside the cross-case null.
6. **Raw replies.** `raw.json` keeps the Agent tool's result and the subagent's assistant transcript lines verbatim; Sentinel derives findings, model, tool-use count, tokens and wall time from it (replaces `findings.json` and the orchestrator-written `model` and `usage`).
7. **Rename scope (open call 2, adopted).** Every identifier with a hit on self-contained SmartBugs and synthetic files; never on dev pairs. Sentinel takes `label.functions` (and the qualified names) through the rename map. Cases 035, 043 and 053 are now fully renamed.
8. **Leak words on dev pairs (open call 1, adopted).** A hit counts toward the flag only through the token-to-class map (`token_classes` in `leak-tokens.json`) or a twin difference. Flagged runs: 26 → 4.
9. **Nits.** HIT and SEPARATED need the contract too; Sentinel FAILs on run folders for cases or versions not in the list; a run past the cap counts as no findings; "the whole file" → "the file" in the template.
10. **The label union kept (open call 3)**; the 3 denial-of-service disagreements are named in the Labels section.
