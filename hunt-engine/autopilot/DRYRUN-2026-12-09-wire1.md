# Dry run after the wiring of 9 Dec 2026 (branch claude/hunt-wire-1, no hunt)

Re-runs the steps of `DRYRUN-2026-12-09.md` that this change touches. No hunt, no network, no code, finding, judging
or discussion page opened; MODE.json untouched (practice).

| Step | Command | Result |
|---|---|---|
| 0 mode | `mode_check.py --since HEAD` | practice, exit 0 |
| 0 rules | `rules_current.py` | v4, 9 files present, **candidate: RC-20261209-judge-reasons**, no problem, exit 0 |
| 9 register | `rule_candidate.py register hunt-engine/rule-proposals/RC-20261209-judge-reasons/PROPOSAL.json` | `registered RC-20261209-judge-reasons`; a second register: `REFUSED: ... already being tested (one at a time)` |
| 9 status | `rule_candidate.py status` | rules v4; candidate RC-20261209-judge-reasons, replaces `gate_judge_prompt` with `rule-proposals/RC-20261209-judge-reasons/07-gate-judge-v5-candidate.md` (v5-candidate), from_run 2026-12-09-c4-2026-04-k2, tuned_on 56 contests (K2 + the 55 report-study contests), registered 2026-12-09, tries 0 |
| 2 decide (practice) | `rule_candidate.py decide <K2 backfilled record + planted candidate arm: CERTAIN 8 of 8, $99,999> --dry` | `not-a-test (run does not count as unseen (kind past: judged results existed before the run (practice never counts)))`, exit 0: a practice run cannot decide even with a winning arm |
| 2 decide (old blind) | `rule_candidate.py decide runs-index/records/2026-12-08-c4-2025-11-megapot-blind3.json --dry` | `not-a-test (... kind blind ...)` |
| 2 decide (all five records) | `decide <each record> --dry` | all five `not-a-test`; RULES-CURRENT.json unchanged by them |
| 8 records | `run_record.py backfill --dry` | 5 records valid, none counts (unchanged: the scorecard is not touched by this change) |
| 5b package, real run | `live_package.py prepare rust-track/runs/k2 A-01 --lists validity-gate/practice-k2-v4-sanity/verdicts/lists.json` | `REFUSED: A-01 is not on the CERTAIN list`, exit 1 (K2 has no CERTAIN claim under v4) |
| 5b package, fixture (scratch dir) | `prepare <fixture run> A-01` in practice mode | written inside the run (`<run>/packages/A-01/`: PROOF.md, SEND.json "never (practice)", WRITER.md, claim.json, test/); nothing under `bounties/` |
| 5b check | `live_package.py check <package>` | before the writer: REPORT/RUN/COVER missing; a machine-style draft (test name left in, mock not disclosed): 2 pre-send problems; the fixed draft: `package ok (nothing sent)` |
| tests | `python3 -m unittest discover -s hunt-engine/tests` | 53 passed (34 before + 19 new in `tests/test_wire1.py`) |

Note: the K2 replay log carries only `test ... ok` lines (no `--nocapture`), so a K2 package would have only the pass
line to paste; AUTOPILOT.md step 5b now asks replays to keep the test's own output.
