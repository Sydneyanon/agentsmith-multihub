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
