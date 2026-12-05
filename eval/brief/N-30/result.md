# N-30 result: classification fix, not a new detector (development data)

Pre-registration: `prereg.md` (2f5bd84, pushed before any number). Input sha256 match the pre-registration (see `result.json` under `inputs`).
Command and output: `n30.log`. Script: `scripts/calibration/n30.ts`, with tests in `n30.test.ts`.

| map | time-manipulation recall (SmartBugs) | at labelled place | fixed FA library | fixed FA mutation | fixed FA real |
|---|---|---|---|---|---|
| incumbent | 0/5 | 0/5 | 0/10 | 56/129 (43.4%) | 0/1 |
| n30-class-map/1 | **5/5** | 5/5 | 0/10 | 56/129 (43.4%) | 0/1 |

**Verdict under the pre-registered rule: PASS.** Recall goes from 0/5 to 5/5, and no fixed-set false-alarm rate rose by more than 10
percentage points, so the candidate is not marked "noisy".

**Limits (read before using it):**
- **The false-alarm check cannot see this change.** No fixed control has class time-manipulation. The mutation generator makes none,
  and the library's time-manipulation entries have no fixed version. "Unchanged" here means "not measurable", not "clean".
- **Precision of the class.** `timestamp` fires on 24 library vulnerable files, and only 5 of them are time-manipulation:
  reentrancy 9, unchecked-call 3, bad-randomness 2, other 2, access-control 1, arithmetic 1, denial-of-service 1.
  It also fires on 22 mutation fixed versions (reentrancy 17, unchecked-call 3, access-control 1, arithmetic 1).
  Live, it would raise a time-manipulation lead on about 19 of every 24 files that do not have that bug.
- **`uninitialized-storage`.** It fires on 3 library vulnerable files, all class `other`. No library class fits it, so it is not scored.
- **Real pairs.** `timestamp` never fires on the 31 development pairs: Slither ran on only 3 of them (compile failures). None of the
  27 misses moves. Of the 4 misses routed to N-30:
  - 2 are file-level location misses (nextgen-core-mint-reentrancy, revert-lend-v3vault-onerc721-reentrancy);
  - 2 fired only informational detectors (solc-version, assembly, dead-code) that no class map should count.
  None of these 4 is a mapping problem this candidate can fix.
- These SmartBugs files were seen before (the brief's own run). This is development evidence. Held-out grading is Grok's.
- The active map in `apps/api/src/engine/capabilities.ts` is unchanged.
