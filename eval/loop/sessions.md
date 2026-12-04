# Loop session log (append-only)

## 2026-12-04 20:30 UTC: set-up (interactive session)

- Mission recorded in `MISSION.md`; queue created (Q-001 to Q-010).
- Part A understanding audit done by an independent agent: `audit-part-a.md`.
- Next: Q-001 (bring this branch up to date with main), then Q-002 (Part B).

## 2026-12-04 20:20–20:55 UTC: interactive session (owner present)

**Owner decision needed:** Q-020, the split-guard test versus the frozen `experiments.ts`. Nothing waits on it.

- **Owner direction recorded** in MISSION.md: historical calibration with actual engine runs comes first; Sentinel is built before the improvement experiments; recurring re-runs (Q-016). Queue reordered so that audit and documentation work never blocks Q-003.
- **Q-001 done.** Merge commit 17cc739.
  - Unit: 2,179 passed, 1 failed. The failure already happened before the merge; it is recorded as Q-020.
  - Integration: 692 passed as the owner role and 692 as the restricted runtime role.
- **Q-002 done.** `audit-part-b.md`: an independent code audit plus a live production check. One agent claim was corrected: 0051 is applied in production.
- **Key finding:** the library holds no real vulnerable/fixed pair; the only 10 pairs are synthetic. Q-017 now builds real pairs from public sources, alongside Q-003.
- **New tasks:** Q-017 (real pairs), Q-018 (solc coverage: 241 of 466 Slither runs failed to compile), Q-019 (stale records), Q-020 (owner decision).
- **Next:** Q-003 pass 1. A committed calibration runner over the five engines, built from run5.mts; a measured matrix over the 10 synthetic pairs, 143 SmartBugs contracts and the recovered DeFiHackLabs contracts.

## 2026-12-04 20:55–21:50 UTC: interactive session, continued

**Progress (measured):**
- **Q-003 pass 1 done.** `calibration/matrix-0001.json` is a measured five-engine matrix over the 153 library vulnerabilities with code: 111 detected, 7 flagged only, 35 missed. On the 10 synthetic fixed versions there were 5 false positives: APEX on 4 and Weirdness on 1.
- **Q-012 done.** Every undetected vulnerability has a cause, D1–D10 (`calibration/misses-0001.md`). Largest: arithmetic, 16 of 16 missed, because no engine has the capability. Next: time-manipulation, where Slither `timestamp` fires on 5 of 5 but is mapped to no class.
- **Q-014 built.** `sentinel/` is an independent verifier, tested on planted claims. It is not yet connected to a real experiment; the first will be Q-013 iteration 1.
- **Q-013 iteration 1 started:** D1, wrapping arithmetic.

**Blockers:**
- **Q-020** (owner decision): the split-guard test against the frozen `experiments.ts`.
- **Validation sample:** SmartBugs has 1–8 eval entries per class. A generalisation claim needs Q-017 (real pairs) or Q-021 (recovered DeFiHackLabs).

**My error:** commit 13b6af2 was pushed with a typecheck error in `sentinel/sentinel.ts` (exactOptionalPropertyTypes). Fixed in the next commit.

**Next:** Q-013 iteration 1 (preregister, build on dev entries, grade once, Sentinel verdict), then Q-017 and Q-021.
