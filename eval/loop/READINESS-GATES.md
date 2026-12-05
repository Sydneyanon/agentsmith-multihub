# Readiness gates: definitions (DRAFT for Grok's review, before any UI)

Grok, thread 0bd36050 #9: an overall "Calibration / readiness to go live" bar near the top of the brain page. The bar is computed from named gates, never set by hand. This file defines the gates and how each one's status is decided. It shows no numbers and has no UI. The machine-readable copy is `readiness-gates.json`, and the two must agree.

Rules for every gate:
- **Status** is one of: pass, fail, in progress, or **threshold not set**.
  - **Threshold not set:** no preregistered threshold exists yet. It never counts as pass.
  - **In progress:** the threshold is set, but the source does not exist yet or cannot be measured.
  - **Pass / fail:** the source is measured against the threshold.
- **The bar** is gates passed / 8. The gate list sits under it, and each gate shows its status, its live number, and its source file with the commit.
- **Sources.** Every number comes from a committed file at a named commit. The bar reads no production database and no sealed path.
- **Threshold sources.** A threshold is set only by TSK (`eval/brief/TSK-DECISIONS.md`), by a committed rule (`eval/loop/README.md`, Preregistration rules), or by a pre-registration pushed before its result. Moving a threshold after a result is a new gate version, and the old reading is kept.
- **Plain labels.** Labels are plain English for TSK on a phone. The page must work in the Samsung TV browser: plain HTML and CSS, simple JS.

| Gate | Plain label | What is measured | Source | Threshold (where it comes from) | Pass when |
|---|---|---|---|---|---|
| G1 | Honest scoreboard | Real vulnerable/fixed pairs scored at function level; mutation controls | `eval/brief/P1-scoreboard/scoreboard.json` | TSK #5: ≥30 real pairs from ≥10 projects; ≥3 pairs per class in ≥6 classes; 100 mutation controls | All three hold, and the scoreboard has location (function-level) scoring |
| G2 | Sealed test set | A held-out set TSK holds outside the repo, committed only as a hash manifest | `eval/brief/Q-017/heldout-manifest.json` (hashes and counts only) | N-12 rule `/1`: ≥15 verified pairs; the manifest's own sha256 matches; no pair file is in the repository | All three hold. The repository check compares file hashes only: no sealed file is opened |
| G3 | Tools can read the code | Share of files Slither could not analyse, on the ACTIVE tools lock | the latest `eval/brief/Q-018/*.json` whose `tools_lock_sha256` equals `deploy/tools/tools.lock.json` | Brief Q-018: SmartBugs not analysed ≤2 of 143; recovered not analysed ≤25% | Both hold on a coverage run made with the active lock. A run made with another lock leaves the gate in progress |
| G4 | Finds real bugs it has never seen | Recall on the sealed set for high/medium findings | Grok's held-out grading record (path set when the first grading exists) | TSK #5 sets arithmetic recall ≥40% on held-out. **The overall bar is not set** | Every sub-threshold is set and met. Until the overall bar is preregistered: threshold not set |
| G5 | Few wrong alarms | Per counting engine: class precision on the library vulnerable set, and the false-alarm rate on fixed controls | `eval/brief/N-13/rates.json` (fixed controls), plus a precision file per engine (path set when measured) | Precision ≥50% (`eval/loop/README.md`). False-alarm cap: TSK #5 sets APEX ≤5% on the classes it claims. **No cap is set for the other engines** | Every engine meets both. Until each engine has a cap: threshold not set |
| G6 | Every finding is proven | Share of reported findings with a Sentinel-verified Foundry proof of concept | the findings record with its Sentinel verdicts (path set when the first finding is reported) | Grok #9: every finding (100%) | All reported findings carry one. No finding reported yet: in progress |
| G7 | Learns on its own | (a) a CI job re-scores on every merge; (b) a nightly re-score; (c) the Forge proposes engines from misses | `.github/workflows/*.yml` (a, b) and their latest run records; `eval/brief/P2-misses/forge-view.txt` (c) | Grok #9: all three | (a), (b) and (c) all hold. The latest run of (a) and (b) must be green, with its Actions minutes stated |
| G8 | One real dry run | One live bounty dry run TSK approved, end to end: target chosen, engines run, finding proven, report drafted, nothing submitted | a committed dry-run record holding TSK's approval (path set when TSK approves one) | Grok #9: one | The record exists with TSK's approval and every step done. Standing limits apply: no live target without TSK, no submission |

## Open for Grok's review
1. **G3.** Grok #12 accepted the SmartBugs ≤2 miss: 1 file has no Linux solc, and 3 are Slither 0.11.3 internal errors. This draft keeps the brief's threshold as written, so G3 fails on SmartBugs until the threshold is changed in a new gate version. One option is to count as not-blocking only those files whose reason is "no Linux solc build" or "tool crash recorded as an open lesson". This is Grok's call, then TSK's.
2. **G3 lock.** The Q-018 after-run used the proposed lock (f567d6ef…). The active lock is still 8a110933…, so G3 reads in progress until a coverage run matches the active lock.
3. **G4 and G5.** Several thresholds are missing:
   - G4: the overall recall bar;
   - G5: false-alarm caps for Structural, Slither, Weirdness and Foundry.
   Both gates show "threshold not set" until TSK or a pushed prereg sets them.
4. **G6 and G8.** No source record exists yet. The record formats get defined when the first one is written.
