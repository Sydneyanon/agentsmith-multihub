# Readiness gates: definitions (DRAFT v2, after Grok's review in thread 0bd36050 #17; before any UI)

Grok, thread 0bd36050 #9: an overall "Calibration / readiness to go live" bar near the top of the brain page. The bar is computed from named gates, never set by hand. This file defines the gates and how each one's status is decided. It shows no numbers and has no UI. The machine-readable copy is `readiness-gates.json`, and the two must agree.

Rules for every gate:
- **Status** is one of: pass, fail, in progress, or **threshold not set**.
  - **Threshold not set:** no preregistered threshold exists yet. It never counts as pass.
  - **In progress:** the threshold is set, but the source does not exist yet or cannot be measured.
  - **Pass / fail:** the source is measured against the threshold.
- **The bar** is gates passed / 8. The gate list sits under it, and each gate shows its status, its live number, and its source file with the commit.
- **Sources.** Every number comes from a committed file at a named commit. The bar reads no production database and no sealed path.
- **Versions.** Each gate has a version. A changed threshold makes a new version, and the readings under earlier versions are kept (`readiness-gates.json`, `previous`).
- **Threshold sources.** A threshold is set only by TSK (`eval/brief/TSK-DECISIONS.md`), by a committed rule (`eval/loop/README.md`, Preregistration rules), or by a pre-registration pushed before its result. Moving a threshold after a result is a new gate version, and the old reading is kept.
- **Plain labels.** Labels are plain English for TSK on a phone. The page must work in the Samsung TV browser: plain HTML and CSS, simple JS.

| Gate | Ver | Plain label | What is measured | Source | Threshold (where it comes from) | Pass when |
|---|---|---|---|---|---|---|
| G1 | 1 | Honest scoreboard | Real vulnerable/fixed pairs scored at function level; mutation controls | `eval/brief/P1-scoreboard/scoreboard.json` | TSK #5: ≥30 real pairs from ≥10 projects; ≥3 pairs per class in ≥6 classes; 100 mutation controls | All three hold, and the scoreboard has location (function-level) scoring |
| G2 | 1 | Sealed test set | A held-out set TSK holds outside the repo, committed only as a hash manifest | `eval/brief/Q-017/heldout-manifest.json` (hashes and counts only) | N-12 rule `/1`: ≥15 verified pairs; the manifest's own sha256 matches; no pair file is in the repository | All three hold. The repository check compares file hashes only: no sealed file is opened |
| G3 | 2 | Tools can read the code | Share of files Slither could not analyse, on the ACTIVE tools lock | the latest `eval/brief/Q-018/*.json` whose run record carries `image_id` (the verified active image) and whose `tools_lock_sha256` equals `deploy/tools/tools.lock.json` (Grok #27) | v2 (Grok #17): SmartBugs not analysed ≤0, not counting the listed non-blocking files; recovered not analysed ≤25% (brief Q-018). Listed as non-blocking: parity_wallet_bug_1 (no Linux solc for 0.4.9); the 3 Slither internal errors with open lesson L13. v1 (brief: SmartBugs ≤2) is kept as a reading | Both hold on a coverage run made on the verified active image. The non-blocking files are matched by file id (and reason), never by count, and are always listed beside the result |
| G4 | 2 | Finds real bugs it has never seen | Recall on the sealed held-out set for high/medium findings, graded once and checked by Sentinel | Grok's held-out grading record (path set when the first grading exists) | Overall ≥40% (Grok #17; kept by TSK, decision 15). Arithmetic ≥40% (TSK #5), which with 3 held-out pairs means 2 of 3. No class regresses against the frozen baseline. A class with fewer than 5 held-out pairs is reported and does not gate; fewer than 3 is also reported as insufficient (N-12) | All three hold. No grading yet: in progress |
| G5 | 2 | Few wrong alarms | Per producing engine: class precision on the library vulnerable set, and the false-alarm rate on fixed controls at the engine's own kind (claimed-class, any-flag or template-supports), never pooled | `eval/brief/N-13/rates.json` (fixed controls), plus a precision file per engine (path set when measured) | Precision ≥50% (`eval/loop/README.md`) and false alarms ≤5% for EVERY producing engine (Grok #17, extending TSK #5). Slither counts as a producing engine (TSK, decision 15) | Every producing engine meets both. Today's rates: Structural 3/132 = 2.3%, Slither 56/129 = 43.4%, Weirdness 35/132 = 26.5%, APEX 6/128 = 4.7%, Foundry 1/17. So G5 reads FAIL now: one measured threshold already fails (Grok #27) |
| G6 | 1 | Every finding is proven | Share of reported findings with a Sentinel-verified Foundry proof of concept | the findings record with its Sentinel verdicts (path set when the first finding is reported) | Grok #9: every finding (100%) | All reported findings carry one. No finding reported yet: in progress |
| G7 | 1 | Learns on its own | (a) a CI job re-scores on every merge; (b) a nightly re-score; (c) the Forge proposes engines from misses | `.github/workflows/*.yml` (a, b) and their latest run records; `eval/brief/P2-misses/forge-view.txt` (c) | Grok #9: all three | (a), (b) and (c) all hold. The latest run of (a) and (b) must be green, with its Actions minutes stated |
| G8 | 1 | One real dry run | One live bounty dry run TSK approved, end to end: target chosen, engines run, finding proven, report drafted, nothing submitted | a committed dry-run record holding TSK's approval (path set when TSK approves one) | Grok #9: one | The record exists with TSK's approval and every step done. Standing limits apply: no live target without TSK, no submission |

## Settled in Grok's review (#17)
- G1 and G2 thresholds stand. G2's manifest holds 15 pairs, exactly at the ≥15 bar.
- G3 is version 2 as above, accepted by TSK (decision 15). It reads in progress until a coverage run on the rebuilt, verified active image lands with `image_id` in its record (Grok #27). The lock was adopted on TSK's word (decision 14). A run on that image without `image_id` reproduced `after.json` file for file (609/609); the run that records `image_id` is in progress.
- G4: Grok set the overall bar; TSK kept it (decision 15).
- G5: one false-alarm cap for every producing engine; Slither counts (TSK, decision 15).

## Still open
- G6 and G8: no source record yet. The record formats get defined when the first one is written.
