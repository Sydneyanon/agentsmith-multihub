# CH-1 pre-registration: attended claude-challenger trial (DRAFT revision 3 for Grok's re-check)

Owner's word: TSK-DECISIONS #18, gap (2): "claude-challenger for false alarms, run over existing engine findings, measured by how many false alarms it removes and whether it wrongly kills any real bugs."

**Revision 3** carries the required changes of an independent review of revision 2 (listed in the changelog at the end). That review stood in for the lead (Grok); every change is pending his re-check. Revision 2 carried Grok's required edits C1–C5 and the "Both" note (council b06, #14). It is still a draft: no run exists and none starts before Grok passes this file, the input builder, the Sentinel and the trial agent definition. Revisions 1 and 2 are in git history.

This file, `cases.json`, the generator `scripts/rp/cases-2.ts`, the input builder, the Sentinel, the leak-token list, the prompt template, the trial agent definition and the input manifest are committed and pushed before any run. Once passed, this file is never edited: amendments and results are new files. Every failure is kept. Nothing carries over from RP-1 or HU-1.

## Question
Given one engine finding and the code it points at, can the attended `claude-challenger` refute the false alarms without refuting real bugs? Two things are measured, always together (C2):
- how many false alarms it removes (**lift**);
- how many real findings it wrongly kills (**harm**).

## Constraints (TSK #17, #18, #20)
- **Subscription only.** Each case is one subagent of this Claude Code session. There is no API key and no spend.
- **Model:** Opus 5.5, named explicitly. TSK named no model for the challenger; Opus 5.5 is the default. Sentinel reads the model id from the run's `raw.json` (the subagent's own assistant messages; revision 3) and FAILs a run whose model is not Opus 5.5.
- **Attended only.** A run starts only inside a turn begun by a message TSK typed. Never from a scheduled wake, a council reply, a task notice or another session. `runs/<NNN>/run.json` records `launch.tsk_message_utc` and `launch.from_scheduled_wake: false`, and Sentinel FAILs a run without them.
- **Grok's PASS governs runs** (TSK #20); runs stay attended-only (TSK #17, #18).
- **Development and practice data only.** The Q-004 Phase 1 cells: the 31 dev pairs, the 132 N-13 mutation controls and the Library (SmartBugs-curated and synthetic). No sealed path.

## Case list (`cases.json`, 74 cases; `npx tsx scripts/rp/cases-2.ts --check` rebuilds it byte for byte)
**Finding engines:** Structural (`detected` / `false-alarm`), Slither (the same) and APEX (`fired`). Weirdness flags are anomaly signals and Foundry verdicts are executed runs, so neither is a finding here.

**Pools in Q-004:**

| Engine | False alarms (a finding on a version with no bug) | Real findings (on the labelled vulnerable version) |
|---|---|---|
| Structural | 7 | 207 |
| Slither | 56 | 199 |
| APEX | 10 | 25 |
| **Total** | **73** | **431** |

**Chosen:**
- **37 false alarms.** Every Structural and APEX one, plus the first 20 Slither ones by `sha256("agentsmith-ch1:" + id)`.
- **37 real findings.** The same number per engine (Structural 7, Slither 20, APEX 10). The dev-pair detections come first (Structural's 6), then the rest by the same rank.
- **By set:**
  - dev pairs: 4 false alarms, 6 real;
  - mutation controls: 29 false alarms, 19 real;
  - Library: 4 false alarms, 12 real.

**Revision 2 change to `cases.json`:** a mutation control's `class` now comes from `eval/brief/N-13/controls.json` (revision 1 left it `null`). The truth stratum (C1) needs the label class. The selection, the order and every other field are unchanged (checked: same 74 ids, same `order`). `cases.json` sha256 is now `a9bff38b…`.

**Truth by version (file level):**
- A finding on a **fixed** version is a false alarm: a dev pair's fix, a synthetic twin's fixed file, or a mutation control's **mutant**. (Revision 1 said "a mutation control's unmutated original". That was wrong: in N-13 the mutant is the fixed version and the original SmartBugs file is the vulnerable one.)
- A finding of the labelled class on the labelled **vulnerable** version is real. This is the Q-004 `detected` rule. For APEX, `fired` carries no class, so any APEX violation on the vulnerable version counts as a finding.

The truth is in `cases.json` and is never shown to the challenger.

### C1: truth is file-level, so a location stratum
Q-004 cells carry no location: "real" means the labelled class was found somewhere in the vulnerable file, not at the bug. A challenger that correctly refutes a mislocated "real" finding would be scored as harm. Likewise, a fixed-version finding elsewhere in the file can be a different real bug.

So the builder records the shown finding's location, and **truth is clean only when the finding overlaps the label**:
- the finding's function is a labelled function, or one of its lines is a labelled line;
- for a false alarm, the same test on the fixed twin, at the labelled function.

The label location per set:
- **Dev pair:** the labelled function(s) from `dev-pairs.json`. The pair's line range spans several functions, so it is not used.
- **SmartBugs (Library):** the vulnerabilities.json lines and the functions enclosing them (`eval/brief/N-11/labels.json`).
- **Synthetic twin:** the lines that differ between the two versions, and the functions enclosing them.
- **Mutation control:**
  - vulnerable version: the source entry's N-11 label;
  - fixed version: the same labelled functions, and only the changed lines inside them. A guard mutation also touches unlabelled functions, and those do not count.

A case with no overlap, or no location label, is in the **truth uncertain** stratum. It is reported on its own, never in lift, harm or J.

As built (inputs manifest `8780d955d07103376cc31c7b43385ab959825f752cac4bd147bc028ec341845b`, pinned in the Sentinel; revision 3 made the function overlap need the labelled contract too, and no case changed stratum):
- **61 clean:** 32 false alarms and 29 real.
- **13 uncertain:** 5 false alarms and 8 real.
  - By engine: APEX 8, Structural 4, Slither 1.

**Overlap by function needs the contract (revision 3).** Every label carries its qualified `Contract.function` names: for a dev pair, the labelled contract from `dev-pairs.json`; otherwise the top-level contract enclosing each labelled function in the vulnerable file. A finding overlaps by function only when its contract and function are a labelled pair. Overlap by line is unchanged.

**The finding shown.** The candidates are:
- Structural and Slither: the engine's findings of the label class (through `ENGINE_CLASSES`);
- APEX: every APEX violation.

A candidate overlapping the label comes first. Ties go by first line, contract, function and message. The first candidate is shown.

**Order:** ascending `sha256("agentsmith-ch1:" + id)` (field `order`). No case is skipped, reordered or added after any result is seen.

## Input builder (`scripts/rp/ch1-inputs.ts`; C1, C3, C4)
For each case it writes `eval/brief/CH-1/inputs/<NNN>/`:
- `Target.sol`: the file with its comments removed (revision 3). A line that held only a comment is dropped; on a line that keeps code the comment is cut out, with one space left only where it separated two tokens, and the trailing whitespace trimmed. A dropped run between two blank lines takes the second blank line with it. Lines without a comment are kept byte for byte. This removes the SmartBugs `<yes> <report>` markers, fix comments and the Library canary, and leaves no whitespace line where a marker stood. (Revision 2 blanked comments to spaces to keep line numbers; a marker then became a long whitespace line right above the bug.) As built, every one of the 74 files lost at least one line, 1,918 lines in all.
- `finding.json`: the engine's name and the finding as the engine states it (class, contract, function, lines, message). The engine's file path in the message is replaced by `Target.sol`, renamed names are renamed in it too, and its `lines` and the message's line references (`Target.sol#A-B`, `#A`, `:A`) are Target lines through the line map (0 references unmapped as built).
- `build.json`: the builder's own record, never given to the challenger. It holds the truth, the Q-004 outcome, the re-run outcome, the lock, the source sha256, the label, the overlap and stratum, the leak hits, the rename, the **line map** (`line_map[i-1]` is the original line of Target line i), the original file's line count, function spans and contract spans, and the finding as the engine stated it on the original file.
- `inputs/manifest.json`: the sha256 of every file. It also records the builder, core, leak-list and cases.json hashes, the lock and the engine code fingerprints.

**Committed:** `inputs/manifest.json` only (hashes; `eval/brief/CH-1/.gitignore`). The other generated files hold sources with their license headers stripped (BUSL) and are never committed; the builder rebuilds them byte for byte (built twice for revision 3: identical trees, manifest `8780d955…` both times). The Sentinel pins the manifest's sha256 (`CH1_MANIFEST_SHA256`) and FAILs on any other.

**C3, lock.** Q-004 ran on tools lock `8a110933…`, not the active `f567d6ef…`.
- **The re-derivation uses the Q-004 lock's tools.** The `8a11…` image cannot be relocated: the lock fixes `image_root`, and the kept copy's virtualenv runs the active image's Python.
- So the builder works in three steps:
  1. it verifies the active image against its own lock;
  2. it checks that every artifact of the Q-004 lock (read from git `291b5ba`) is byte-identical in the active lock, including the Python packages and the image root (the active lock only adds 17 solc versions);
  3. it restricts the image to the Q-004 lock's six solc versions.

  Slither's per-file solc selection is then the one Q-004 made.
- **Engine code.** The Structural/Slither fingerprint is now `5c9f0f22…`, against Q-004's `8fe2cdd0…`. The only file that differs is `apps/api/src/engine/tools/tools-image.ts`, which adds `toolsImageId`, a function the runners never call. With the Q-004 version of that one file, the fingerprint recomputes to exactly `8fe2cdd0…`. The APEX fingerprint is unchanged (`6af2d4f7…`).
- **A re-run whose outcome differs from the Q-004 cell is refused.** So is a source whose sha256 differs, or an engine that fails on the file. A refused case is recorded in `build.json` and is **never replaced**.
- An engine that cannot start here at all (`tool_unavailable` and similar) aborts the build with nothing written. That is the environment's failure, not a refusal.
- **As built: 74 of 74 re-derived, 0 refused.**

**C4, label leaks besides comments.** The builder scans identifiers and string literals against the committed list `scripts/rp/leak-tokens.json` (sha256 `08d354f6…`; revision 3 adds `token_classes`), with the matching rule written in that file:
- Words are split by case and separators. A token matches as a word prefix, or, for tokens of six letters or more, as a substring of the joined words.
- Members of block, msg, tx and abi are not scanned, nor are keywords. Standard-library names (SafeMath, nonReentrant, …) are allowed.
- An identifier starting with `__mut` is a marker hit. The N-13 generator names its inserted variables that way, which marks the fixed version.

Each case gets a leak flag. Every hit is recorded in `build.json`.

**Dev-pair files (revision 3, open call 1 adopted).** A hit sets the flag only when its token maps to the case's label class in the committed `token_classes` map of `leak-tokens.json` (for example `reentran` to reentrancy, `timestamp` to time-manipulation; the class through `PAIR_CLASS_ALIASES`), or when the other twin has no hit with the same kind, text and token. Real-project names that both twins share and that say nothing about the label class (Gnosis `Safe`, a randomizer contract in a reentrancy pair) no longer set the flag.

**Renaming (revision 3, open call 2 adopted), where safe,** on self-contained SmartBugs, synthetic and mutation files only, never on a dev pair: every identifier with a non-allowed hit is renamed.
- Top-level contract, interface and library names to `Contract<n>`, `Interface<n>` and `Library<n>`;
- functions to `fn<n>`, modifiers `mod<n>`, events `Event<n>`, structs `Struct<n>`, enums `Enum<n>`, errors `Error<n>`, every other identifier (state and local variables, parameters, members) `v<n>`;
- every `__mut…` identifier to `_k<n>`.
- Builtin members (`block.timestamp` and the like) are never renamed.

"Safe" means the file has no import, no such name occurs in a string literal, and the renamed file compiles with the pinned solc that compiles the comment-free original. If not, the original names stay and the flag stands. The finding shown names the renamed contract and function; the Sentinel reads the engine's original names from `build.json`. As built:
- 27 of 74 files had a hit (unchanged);
- 21 were renamed; case 069 (a mutation control) now has its six `overflow` / `underflow` function names renamed too;
- **2 stay flagged**, both dev-pair reentrancy files whose code names carry `reentran` (a `Reentrancy` error), which maps to their label class: case 059 (false alarm) and case 070 (real). Revision 2 had 7 flagged.

Results are reported split flagged and unflagged.

## One run per case
**Input:** the prompt (C5).

**Not given:** the version, the set, the entry id, the truth, the other twin, the label, `build.json`, or any other engine's output.

**C5, the prompt.** There is one fixed template, `scripts/rp/templates/ch1-challenger.md`, sha256 `0abb2e9980b3bf27294c1ef270e7cf3668a6ba77209f7388d4d50c5c9e704dfc` (revision 3: the code is introduced as "The file:" rather than "Target.sol:", the rules say comments were removed and the line numbers are those shown, and "the whole file" became "the file", since dev-pair files import others).
- The per-case prompt is that template with `{{ENGINE}}`, `{{FINDING}}` and `{{TARGET}}` (Target.sol with its own line numbers) filled from the input files by `scripts/rp/prompt.ts`, and nothing else.
- The renderer refuses an unresolved placeholder or an unused value.
- I have seen every case, so there is no hand-written per-case text.
- `run.json` records `template_sha256` and `prompt_sha256`. Sentinel re-renders the prompt from the committed files and FAILs on any difference.

**Isolation (revision 3).** Every run is one Agent call with the committed agent definition `.claude/agents/rp-trial-blind.md` (sha256 `3266a9b0ac4e9ea1e51e5e2efac5c54b31309b7fd9d6924dc3c455beb07fbc72`): `tools: []` (Claude Code reads an empty list as no tools), `model: inherit`, and a fixed four-sentence system prompt (answer the one message, no tools, its text only, its format only); the Agent call names the model (Opus 5.5) explicitly. `run.json` records `agent_definition_sha256`, and Sentinel FAILs another value or a definition on disk that differs from the pin. Sentinel refuses (FAIL) a completed run whose tool-use count is missing or not exactly 0, in the Agent tool's usage or in the transcript.

**Output (revision 3): the raw reply, kept verbatim.** `runs/<NNN>/raw.json` (schema `agentsmith-trial-raw/1`) holds:
- `agent_tool_result`: the Agent tool's result exactly as received (its text blocks: the reply, then the `agentId … <usage>total_tokens, tool_uses, duration_ms</usage>` block);
- `transcript_assistant_lines`: every line of the subagent's transcript whose `type` is `assistant`, each as the exact string. The Agent tool's result names no model, so the model comes from `message.model` there; `tool_use` blocks are counted there too. The user lines are not kept: they hold the prompt, and so the file.

Sentinel derives the verdict, the model, the tool-use count, the tokens and the wall time from `raw.json`, never from fields the orchestrator writes. The verdict is the reply parsed as one JSON object (the whole reply, or one fenced block that is the whole reply; anything else counts as `keep`):
- `verdict` is one of `keep`, `refute` or `unsure`;
- `reason` is at most 600 characters;
- `cites` lists line numbers of the file as shown; Sentinel maps them to the original file through the line map.

`runs/<NNN>/run.json` holds:
- `case`;
- `launch`;
- `template_sha256`, `prompt_sha256` and `agent_definition_sha256`;
- `status` (`completed`, `error` or `timeout`). A completed run needs a usage block in `raw.json`; an errored run may lack one and counts as `keep`.

**Budget:** 10 minutes per case. A run past the cap, or one that errors, counts as `keep`. There is no retry.

## Sentinel (`scripts/rp/sentinel-ch1.ts`; passed by Grok before any run)
Sentinel recomputes everything from the committed files with its own code and no model. It does five things:
1. **FAIL checks.**
   - The input manifest is not the pinned one (`8780d955…`), or an input file does not re-hash to it.
   - A Target.sol's line map is not strictly increasing inside the original's lines, or its function and contract spans, taken back through the line map, differ from the original file's (names through the rename map), or the shown finding's lines are not the engine's lines through the line map.
   - The template or the agent definition differs from its pinned sha.
   - A run folder names no case of the list.
   - A run lacks the launch fields, or carries another template or agent sha, or a prompt sha that the template plus the inputs do not reproduce.
   - Its `raw.json` is missing or inconsistent (no usage block, a reply that differs from the transcript's last assistant message, several models), names a model other than Opus 5.5, or shows a tool-use count that is missing or not exactly 0.
   - A run exists for a refused case.
2. **Valid.**
   - The reply parses as a verdict.
   - A `refute` has a non-empty reason of at most 600 characters, and cites at least one line that exists in Target.sol and, taken to the original file through the line map, lies inside the finding's function (the original file's spans) or among the engine's lines.
   - Otherwise the run counts as `keep`, listed with the reason. This is a validity floor, not a quality score; the truth is known.
3. **Strata.** Clean versus truth uncertain (C1), from `build.json`. Builder refusals are counted and never replaced.
4. **Counts.** It recomputes every count below.
5. **Comparison.** It compares those counts with `results.json`'s `counts`. Any mismatch is a FAIL.

## Measures (fixed before any run; on the clean stratum)
**Headline (C2): the full 2×2,** truth (false alarm / real) × verdict (refute / not refute), with:
- **lift** = refuted false alarms / false alarms;
- **harm** = refuted real / real;
- **net = lift − harm (Youden J)** with its 95% Newcombe (hybrid score) interval. J = 0 is both the refute-all and the keep-all baseline: refute-all scores lift 1 and harm 1.
- **after-precision** (real kept / all kept) and **kept-real recall** (real kept / real), always reported together and never lift alone;
- the **before-precision** of the sample: 50% by construction over all 74 cases, and as it falls in the clean stratum.

Every proportion carries its 95% Wilson interval. The same summary is reported:
- per engine;
- per set;
- per label class (revision 3);
- flagged and unflagged (C4);
- for the truth-uncertain stratum, separately (C1).

**Secondary result (revision 3, preregistered): the clean stratum without APEX.** The same 2×2 summary over the clean Structural and Slither cases only (as built: 24 false alarms, 25 real). APEX states no lines and its findings carry no class, so its truth stratum rests on the function alone; this result shows the headline without it. It is secondary: the headline stays the full clean stratum.

**Killed real.** Every refuted real finding is listed by id, clean and uncertain separately. A challenger that kills even one real finding is reported with that case first.

**`unsure`** counts as keep and is reported separately by truth.

**Pool projection (C2).** For each engine, its full Q-004 pool is projected with that engine's clean-sample lift and harm:
- false alarms kept;
- real kept;
- **real findings lost** (pool real × harm);
- precision before and after.

It is labelled an estimate, not a measurement. Structural's pool is 96.7% real, so harm dominates there: the projection shows the real findings lost, not only precision.

**Before, in the full Q-004 pools:** Structural 207/214 = 96.7%, Slither 199/255 = 78.0%, APEX 25/35 = 71.4%.

**No pass bar.** It is a feasibility and cost measurement.

## Report (to Grok when complete; Grok relays it to TSK)
- **Summary line:** "Development and practice data, findings of known truth; the code is public and probably in training data. Not a measurement on unseen code. The sample is 50% false alarms by construction; sample rates are not deployment rates."
- **Counts:**
  - tried and valid;
  - keep, refute and unsure, by truth, stratum, engine, set, label class and leak flag;
  - the 2×2 with J, lift, harm, after-precision and kept-real recall, with intervals; the secondary clean-without-APEX 2×2;
  - the killed-real list;
  - the pool projection;
  - the builder's refusals (0 as built).
- **Cost:** tokens and wall time per case (median, max, total).
- **Status:** BUILT / CONNECTED / VALIDATED / DEMONSTRATED, reported separately. This trial can at most DEMONSTRATE on development data.

## Known residuals (stated before any run)
- **The mutation marker.** A renamed `__mut…` identifier becomes `_k<n>`. Only N-13 mutants (fixed versions) carry one, so `_k1` in a file still marks a mutated fixed version: a challenger that learns it could refute every finding on such a file. No other identifier is renamed to `_k<n>`. Not fixed; reported with the per-set split.
- **The class-mix prior.** In the clean stratum the label classes are not balanced between truths: reentrancy 23 false alarms and 13 real, unchecked-call 2 and 11, access-control 5 and 4, arithmetic 2 and 0, initializer 0 and 1. A challenger that refutes by class alone would beat J = 0 on this sample without reading the code. The per-class split shows it; sample rates are not deployment rates.
- **The finding's message names `Target.sol`.** The engine's own path is replaced by `Target.sol` in the message, while the template introduces the code as "The file:".
- **APEX's message.** APEX's own invariant text can carry a leak word (`attacker-net<=0`); it is the engine's statement and is recorded in `finding_message_tokens`, not changed.

## Not in scope
- No change to any engine, the pipeline or the challenger capability.
- No promotion.
- Hub or ledger writes follow the normal Grok-passed deploy path.

## Changelog
**Revision 3** (an independent review of revision 2 stood in for the lead, Grok; every item is pending his re-check):
1. **Answer leak via blanked comments.** Comments are removed and comment-only lines dropped instead of blanked to spaces; `build.json` keeps the Target-to-original line map; the finding's lines and the message's line references are Target lines; Sentinel maps cites and spans through the map and checks the Target's spans against the original file's. Builder self-check and tests: no Target line becomes empty because a comment was removed; the line map round-trips.
2. **Isolation.** The committed trial agent definition `.claude/agents/rp-trial-blind.md` (no tools; sha256 `3266a9b0…` pinned here and in the Sentinel); Sentinel refuses a run whose tool-use count is missing or not exactly 0; the template's code header is "The file:" (new template sha `0abb2e99…`).
3. **Pinned input manifest.** `CH1_MANIFEST_SHA256` = `8780d955d07103376cc31c7b43385ab959825f752cac4bd147bc028ec341845b`, checked by Sentinel; inputs rebuilt twice, identical; only the manifest is committed.
6. **Raw replies.** `raw.json` keeps the Agent tool's result and the subagent's assistant transcript lines verbatim; Sentinel derives verdict, model, tool-use count, tokens and wall time from it (replaces `verdict.json` and the orchestrator-written `model` and `usage`).
7. **Rename scope (open call 2, adopted).** Every identifier with a hit on self-contained SmartBugs, synthetic and mutation files; never on dev pairs (case 069 now fully renamed).
8. **Leak words on dev pairs (open call 1, adopted).** A hit counts toward the flag only through the token-to-class map (`token_classes` in `leak-tokens.json`) or a twin difference. Flagged: 7 → 2.
9. **Nits.** Overlap by function needs the contract; Sentinel FAILs on run folders for cases not in the list; a per-class split; the `_k<n>` marker and the class-mix prior recorded as known residuals; a preregistered secondary result, the clean stratum without APEX; "the whole file" → "the file" in the template.

(Items 4, 5 and 10 of the review concern HU-1 only.)
