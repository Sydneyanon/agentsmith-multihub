# LW-1 reviewer comparison: final report (11 Dec 2026)

**Result: FAIL under the pre-registered rule. No improvement.** The candidate (LW-1 lost-write leads added to the
reviewers' static leads) found 0 additional real bugs. The current system caught 7 of 11 cases, the candidate 5.
Sentinel (independent Opus review) confirmed the numbers with corrections: the two losses are reviewer triage
variance, not harm from LW-1, and the LW-1 leads were effectively never read. The candidate stays frozen; nothing was
registered, promoted, merged or deployed.

Plan: `../PLAN.md` (e458fb4). Protocol: `../arms/ARMS-PROTOCOL.md`. Tool-only result: `TOOL-RESULTS.md`.
Evidence bundle: `arms/` (replays, matcher input and verdicts, run claims and tests, cost, ops log, scripts).
Sentinel's full report: `arms/SENTINEL.md`.

## The four questions

| Question | Answer |
|---|---|
| Additional real bugs found by the tool-assisted reviewers | **0.** cur caught P02, P04, P06, P07, P09, P11, P12 (7); lw1 caught P02, P07, P09, P11, P12 (5). No case caught by lw1 only. |
| Independently reproducible and valid | Of the 22 matched claims, all 22 tests pass on replay; Sentinel re-ran 7 (both arms, every case) and all show the claimed mechanism. Across all 44 runs, 43 have every test passing; rbdab37 (P01, lw1) does not compile (forge-std under pinned solc 0.8.11) and has no matched claim. |
| Extra false leads / wasted investigations | **0.** Of LW-1's 12 high/medium leads, 9 confident false alarms were never mentioned by any reviewer. Cost: lw1 3.40M tokens vs cur 3.24M (+4.9%, limit 15%); 209 vs 194 minutes. |
| Met the threshold of at least two additional real bugs? | **No.** 0 extra, 2 losses (P04, P06). |

## Corrections from Sentinel (accepted)

1. **The losses are triage variance, not LW-1.** P04: an lw1 run found the exact bug and filed it seen-low ("only the
   rate is lower"); the cur run filed the same analysis as a Low claim. Slither's base lead (index 16) already pointed at
   it for both arms. P06: LW-1 had no lead at all; both lw1 runs found the bug and downgraded it as DAO-only.
   Same-lens runs on effectively identical inputs flip in about 18% of cells; a 2–0 case split gives p = 0.5.
2. **The leads were not delivered.** They were appended at the end of 160–680 KB `static-leads.json` files, tagged
   Medium among 64–144 Highs, under a task line that says "(these pay nothing)". Reviewers read only the head of the
   file; 1 of 20 lw1 runs printed every lead. No reviewer output mentions LW-1. In effect both arms got the same input,
   so this measured run-to-run noise, not LW-1.
3. **P01 is not scorable.** Under solc 0.8.11 the first delegation panics before the memory-copy branch can run, so no
   attacker-only passing test can exist. All 4 runs saw the key and correctly called it unreachable.
4. **The design could not show "LW-1 hurts" or "LW-1 helps if read".** One sample per arm and lens, lens confounded
   with run, and a ceiling of about 2 extras on this set.
5. **The diagnosis was wrong for this class.** The working hypothesis (CLASSES K4, "examined but not suspected") is not
   supported: reviewers reached the key mechanism in 10 of 11 cases (all but P03). The misses were suspected, then
   dismissed as masked, admin-only, view-only or low impact. The loss is at **triage**, not perception.
6. **OPS-LOG undercounted the forge problem:** 8 wave-1 runs lacked forge (5 cur, 3 lw1), not 5. Extra three:
   rc0d97a, r2c9c4d, ra5db3b (all cur). None of the affected cases is a loss.

## What actually improved

Nothing in detection. What we learned:
- LW-1 as a detector is accurate on its own (see `TOOL-RESULTS.md`), but appending its output to a long lead file is
  a dead channel.
- The real loss on this bug class is reviewers dismissing bugs they already found. That is the next target
  (queued as `hunt-engine/rule-proposals/PROPOSAL-20261211-triage-before-dismissal/`, proposal only).

## Disclosed deviations

- Guard v2 applied mid wave 1 to all runs at once (denials: cur 76, lw1 81, mostly path-parsing false positives; no escapes).
- forge missing from PATH for 8 wave-1 runs (above); wrapper v2 only adds the forge path line.
- Checklist path blocked by the guard in every run; similar-patterns empty for both arms.
- P07 scope written by the operator from its README (same for both arms).
- P05 excluded (coverage failure); P03 never found by anyone.
- Kind-b matching corrected before grading (see `TOOL-RESULTS.md`).
- Possible prior exposure: these are well-known past contests and some reviewers recognised them, so perception is
  probably inflated.
- rbdab37 test does not compile (counted as not reproduced). ra8ecfc needed `--ffi` on replay.
- Wave 3 launched in two parts for disk space; finished runs had `out/` and `cache/` removed. Forge cache folders
  were filtered out of the replay source check; no contract source was modified in any run.
- Matcher reasons follow one template; Sentinel's independent re-judge of 159 claims changed no verdict.
