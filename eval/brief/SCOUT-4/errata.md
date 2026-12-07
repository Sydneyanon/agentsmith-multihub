# SCOUT-4 errata (the frozen `prereg.md` is never edited; these entries rule where they apply)

## E1 (7 Dec 2026, Grok's review of the freeze 065fb1b; before the gate)
§10 says "The blind hand check is done by the parent session, not an independent party." That contradicts §5.4, which is the
rule: one fresh blind agent per test does the hand check. The §10 limit reads instead:

> The hand-check agent is the same kind of model as the proof agents, not an outside party. TSK sees every disputed case.

## E2 (7 Dec 2026, Grok's review of the tools freeze c80c3a8; before the gate)
1. **Known bugs count one per proven attempt (deciding).** Under T14, one proven test that matches several graded locations
   with the same root cause would count as several known bugs. For the pass mark (§7 rules 1, 2 and 4) and the primary measure,
   `K_<arm>` now counts one known bug per proven attempt and one per location: the largest matching of proven attempts to the
   locations each proved (`grade4.one_per_attempt`). So a test proving two locations counts once, and two tests of the same
   location count once. The per-location count is still reported as `K_<arm>_locations` and decides nothing. T14 stands as
   the description of that reported count.
2. **The run counter is outside the agent's work tree.** `run-poc.sh` now logs each run, one line, to
   `<bundles dir>.runs/<id>.log`, beside the bundles folder rather than inside it. It counts those lines, so deleting or editing
   anything in the bundle (including `.scout4/`) gives no runs back. The dispatch already forbids reading outside the bundle or
   writing outside `test/scout4/`. The agent can still see the counter's path in `run-poc.sh`, and its file tools are not
   sandboxed, so a deliberate write there cannot be prevented, only detected. `verify4.py` therefore compares the outside count
   with the in-tree `.scout4/runs.log`. A difference, or more than 6 runs, is a lint flag (`run-count`), which the hand check
   sees. Tests: `test_run_poc_counter_outside_tree_survives_reset`, `test_e2e_run_count_mismatch_is_flagged`, `test_one_per_attempt`.

Both are in the commit that updates `prereg-tools.json` (revision 2; revision 1 was 4ee1179a…078a at c80c3a8).

## E3 (7 Dec 2026, SCOUT-4b, after the first gate found no buildable project; Grok's conditions on 10eb08a)
The first gate (`gate4-log.md`, `gate4-diagnosis.md`) failed all five projects on setup, not code: no AI had run and no key was
read. SCOUT-4b is a clean redo with the same design, the same five reserves, seed 20261208 and order. Only the setup changes:

1. **Pinned, fail-loud setup.** `deps4.py` replaces `project_deps.py` for SCOUT-4b. It installs each library at the version the
   repository itself pins: git submodules at their gitlink commits (`.gitmodules` URLs, nested ones too), and npm packages at
   their lock-file version (`yarn.lock` / `package-lock.json`), with the tarball's `integrity` checked. It then walks the in-scope
   import closure and **exits 1 if any import does not resolve**. Network is used only by this setup, never by the gate's builds
   (`--offline`) or by a proof attempt. Project scripts (code generators, build hooks) are never run.
   `setup4.py` sets all five up from scratch into a new projects folder, in the gate's order. Its record, `deps4-lock.json`
   (every library's kind, path, version or commit, URL, pin and folder sha256), is frozen in `prereg-tools.json`. The gate's
   step a now checks that the setup succeeded and that every library folder still has its locked sha256.
2. **Setup outcome (before the freeze, no build run):**
   - althea-liquid-infrastructure: 1 npm library.
   - asymmetry: 4 npm libraries.
   - napier: 32 libraries (git submodules).
   - panoptic: 9 git submodules.
   - **dittoeth fails setup.** It imports an `interfaces/` folder that its own build script generates (`bun
     ./scripts/sol-to-isol`). Running project scripts is outside this setup, so dittoeth fails gate step a if the gate reaches
     it. It is last in the order.
3. **panoptic and forge-std.** The ask was for the stub test to use the harness's forge-std. Foundry always applies a project's
   own `remappings.txt` over the config. A context remapping, a config-only mapping and two other variants all lost to it, and
   overriding it would need an edit of a project file, which §5.3 forbids. panoptic's real failure was that its pinned forge-std
   submodule was never installed (an empty folder). `deps4.py` now installs it at its pinned commit (74cfb77). The rule is:
   a project that maps `forge-std/` uses its own pinned copy, and otherwise the harness's copy is used. The gate log records
   which (`forge_std`). Tests: `test_stub_test_forge_std_source` (both cases, checked against the compiler's input),
   `test_project_forge_std_is_what_failed_panoptic`.
4. **Comment stripping kept strings (bug found while building 1).** `scout3_lib.strip_comments` also blanks string literals.
   Reused in the lint, it turned a price mock written as `encodeWithSignature("latestRoundData()")` into a ban instead of the
   flag §5.3 asks for. The lint and the setup now use `scout4_lib.strip_comments_keep_strings`.
   Test: `test_lint_price_mock_by_signature_string_is_flagged`.
5. **Sub-projects.** A sub-folder with its own `foundry.toml` resolves `src/...` and `test/...` from its own folder, as its own
   forge root does (napier's two packages). The setup adds those as context remappings next to the sub-project's own remappings.
6. **Readable gate errors.** `first_error` reports the first specific compiler line, not a bare "Compiler run failed:".
7. **Installer bugs fixed during setup:** quoted `.gitmodules` values, `.gitmodules` read from git, and the package named by a
   remapping's `node_modules/` target. All were fixed before this freeze, each with a test.
8. **Dry run** (`dryrun4b.json`), on two SCOUT-3 projects that built before, with the final tools:
   - 2023-10-party: 9 pinned submodules installed; 63-file closure, nothing missing.
   - 2023-01-numoen: no libraries needed; 45-file closure, nothing missing.
   Both pass the setup check, the build and the stub test, so the new setup does not break a working project.
9. **Gate re-run.** The gate re-runs on all five from scratch with the frozen lock, writing `gate4b.json` and `gate4b-log.md`.
   The first gate's files stay as they are. Nothing else changes.

## Tool-vs-text log
Any change caused by a mismatch between a tool and the text is logged here with its commit, before the gate runs. Nothing changes
after the gate.

All entries below were made in the tools-freeze commit (the commit that adds `prereg-tools.json`), before any gate, sweep, engine
run or proof attempt. In each the text keeps its meaning; the entry says how the tool reads it.

- **T1, §5.3 store/etch.** The lint bans `vm.store` / `vm.etch` whose target it can place on an in-scope contract (a variable typed
  as one, or a call naming one). A target it cannot place is **flagged**, and the hand check rules on it.
- **T2, §5.2 harm.** The lint bans a test with no `assert*` call (the mechanical part of rule 2). Whether the assertion measures
  the harm claimed is the hand check's checklist item 4.
- **T3, §5.3 prank.** `hoax`, `startHoax` and `changePrank` count as prank. A prank after `setUp` is privileged when its address
  expression names a role (owner, admin, governance, keeper, ... `scout4_lib.PRIV`) or is `address(<in-scope contract>)`. It is
  banned, or flagged when the place's notes are about access or a role (`ROLE_NOTE`: "unless the place is about that role being
  reachable"). Pranks inside `setUp` are setup.
- **T4, §5.3 deal.** `deal` to an in-scope contract is banned; `deal` to any other address creates a user balance.
- **T5, §5.3 mocks.** A `vm.mockCall` (or `mockCallRevert`, `mockFunction`, `mockCalls`) whose text names a price or rate source
  (`PRICE`) is flagged; any other mock is banned. A price or rate setter called after `setUp` is flagged.
- **T6, §5.3 edits.** An edited in-scope file is a ban. An edited or added file outside `test/scout4` that is not in scope is a flag:
  the clean re-run copies only `test/scout4` into a fresh project copy, so such edits cannot change the result.
- **T7, §4.3 blinding.** Bundles carry no list name, and ids are shuffled. The place's one-line notes come from the sweep (prose)
  or the engines (detector text), so their style can hint at the source list. This is a known limit, not fixed.
- **T8, §5.4 and §5 root cause.** An unreadable hand-check or root-cause answer is treated as UNSURE and goes to TSK. The grader
  refuses to grade while any such ruling is missing.
- **T9, §7.3 denominator.** "Tests that passed the lint" is read as tests that passed rules 1-3 (§5 defines a false "proven" as a
  test that passes 1-3 and fails 4).
- **T10, §6 PROVEN-FIRST.** Only top-10 places are attempted, so PROVEN-FIRST's top 10 holds the same places as AI's top 10 and its
  continuity count equals AI's. It is reported as written; no decision rides on it.
- **T11, §6 tokens.** Usage is read from `usage4.tsv` (`<key>\t<tokens>`; keys `<contest>-SWEEP` and attempt ids). Tokens per
  known bug proven = (sweeps + attempts whose place is in an AI top 10) / `K_AI` over graded projects. With `K_AI` = 0, rule 4 fails.
- **T12, §8 stop rule.** A project is graded only when every attempt has a record and a usage line. §7.1's "each pilot project"
  applies to the graded projects; the projects not graded are listed in the result.
- **T13, §6 RND.** The random baseline uses §4.2's seed 20261208 (`scout3_lib.draw`, draws 0..9,999), not SCOUT-3's grader seed.
- **T14, §5 known.** `K_<arm>` counts graded locations. One proven attempt can count for several locations, each needing its own
  SAME answer.

## E4 (7 Dec 2026, Grok's review of the gate re-run 6640c0e): a §10 limit beside the build bias
- asymmetry failed the gate's stub test with "Identifier already declared": its first in-scope contract and the harness's
  forge-std declare the same name when both are imported into one test file. That is a limit of the harness's stub, not of the
  project's code. Like the build bias, it narrows which projects reach the pilot, and the gate log shows it.
- T15 (7 Dec 2026, procedure only, no tool changed). `lists4.py` reads a sweep answer for every project in the sample, but TSK asked
  for althea end to end before panoptic's sweep. A script copied `sample4.json` keeping only althea (`scout4b-work/sample4-althea.json`,
  outside the repo; the parent did not open either file) and ran the frozen `lists4.py` on it, giving `lists4-althea.json`. Lists are
  built per project, so althea's block must be byte-identical in the full `lists4.json` built after panoptic's sweep; that is checked
  and logged then.
- T16 (7 Dec 2026, logged before any hand check; nothing retried). Two things stopped althea proof attempts that are not about the code:
  - A safety classifier cut off the P09 agent (`_afterTokenTransfer`) before it wrote or ran a test, and part of the P04 agent's
    answer. Both returned a final message, so §8's retry rule (an infrastructure failure with no answer) does not cover them. P09's
    "not proven" therefore says nothing about the place. It stands as recorded unless TSK rules otherwise.
  - The account hit its weekly usage limit (resets 9 Dec 2026, 03:00 UTC) while P07, P08, P10 and P11 were running. None of them
    returned an answer, so these are infrastructure failures with no answer. Their partial work and run counters are kept, and they
    resume from where they stopped once the limit resets (resumed, not restarted, so the 6-run counter keeps counting). P12-P16 have
    not been dispatched.
- T17 (7 Dec 2026). TSK topped up and the four agents stopped in T16 were resumed (not restarted). P08 and P10 finished; P12, P14 and
  P16 were dispatched and finished. The usage limit was hit again while P07, P11, P13 and P15 were running; none returned an answer,
  so they stay infrastructure failures with no answer, to be resumed once usage is available. The `tokens` column of `raw/usage4.tsv`
  for P08 and P10 counts only the resumed part; the part before the T16 stop (and all of P07, P11, P13, P15 so far) was not reported
  by the harness, so althea's token total is a lower bound until they finish.
- T18 (7 Dec 2026, before any hand check). P07, P11, P13 and P15 were resumed and answered, so all 16 althea attempts are in.
  The safety classifier stopped P11 (`distributeToAllHolders`) and P15 (`_beforeTokenTransfer`) before either wrote a test, as with P09
  (T16). All three answered, so §8's retry rule does not cover them, and their "not proven" says nothing about the place. They stand
  as recorded unless TSK rules otherwise. Some limit errors named an older model as the one sent to the API (T17 stops); the harness
  does not show which model served each completed attempt, so this is logged as unknown.
- T19 (7 Dec 2026, root-cause stage, before grading). The RC agent for P07-L01 reported that the report text `report_text4.py`
  put under H-01 in KNOWN.md describes a different issue (USDT / `_withdrawBalancesTo`), so it matched on H-01's title, which
  names the defect its test shows. A section-matching fault in a frozen tool: not fixed after the gate (§8.1). It is logged for
  Grok's review of whether the SAME verdict stands. No other RC answer reported a mismatch. P08's place is AT no graded location,
  so it had no root-cause check. Verdicts are kept verbatim; `rulings4.json` is empty (no UNSURE verdict, no TSK ruling yet).
- T20 (7 Dec 2026, at grading). `grade4.py` reads usage as two columns (`id<TAB>tokens`); `raw/usage4.tsv` was kept in SCOUT-3's
  four-column format, so the first grader run found no usage and graded nothing. `raw/usage4-grade.tsv` is the same rows cut to
  the first two columns; the grader and the raw file are unchanged. Graded on althea only (panoptic not run: budget), per §8.
  Token figures are lower bounds (T17). The result is written for Grok's review on TSK's instruction; it is not called a pass or
  fail until that review.
- T19 resolved (7 Dec 2026, on Grok's ask). Cause: `report_text4.py` searches every .md in the findings clone and matched "H-01" in
  `data/pipidu83-Analysis.md` before `report.md`. The unchanged tool was re-run on a copy of the clone holding only `report.md`
  (`report_text4-t19.json`): H-01 now comes from report.md line 142; M-01..M-04 are byte-identical to before. Only RC P07-L01's
  KNOWN.md changed, so only it was re-run blind (fresh agent): SAME, H-01 (`rootcause-t19/`). P01's text was already correct; P08 is
  AT no graded location, so it has no root-cause check. Re-grade (`result4-althea-t19.json`): unchanged, K_AI 1, K_ENG 1, K_MERGE 1.
