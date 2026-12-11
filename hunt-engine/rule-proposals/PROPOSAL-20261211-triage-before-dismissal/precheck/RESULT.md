# Pre-check result: NO-GO (12 Dec 2026)

Frozen rules: `PRECHECK.md` (e6f8e60, pushed before any run). Evidence: `evidence/` (per-case triage.json and tests,
blind matcher in/out, Sentinel report, sample, usage). Tuned-on cases: this is a go / no-go signal, not proof.

## Go rule, condition by condition

| Condition | Result | Pass? |
|---|---|---|
| Key recovered in ≥ 2 of 5 target runs, covering P04 and P06 | Matcher: 2 (P06 rf6f01f-s04, rbe5b44-s04), P04 0 of 3. Sentinel: only rf6f01f-s04 is shown by its own test; rbe5b44-s04's test shows a different mechanism. Confirmed: 1 of 5, P04 none. | **No** |
| Mean promotions ≤ 2 per run | 141 promoted / 44 runs = 3.2 | **No** |
| Sampled junk ≤ 50% | 7 of 20 junk (35%) | Yes |
| P01 key (unreachable) not promoted | Its test failed; stayed dismissed | Yes |

**NO-GO.** The full experiment is not run for this version of the rule.

## Numbers

- 743 dismissed items re-triaged; 486 triggered (65%); 141 promoted.
- Per case promoted: P01 21, P02 10, P03 8, P04 15, P06 13, P07 12, P08 12, P09 16, P10 5, P11 21, P12 8.
- Matcher key matches (9): P06 3, P07 3, P08 1, P11 2. P07 and P11 keys were already claimed by the same runs: no gain.
  P08 rc1cb04-s06 would be a new case-level catch (no run claimed P08's key), but Sentinel found its test never
  exercises the oracle path: **not demonstrated, not counted.**
- Sentinel on 20 random non-key promotions: 7 junk (admin/trusted preconditions, inflated parameters, README scope),
  7 real but adding nothing (6 duplicates of the run's own claims, 1 view-only), **3 solid new Medium+ findings (15%)**:
  P03 ra8ecfc-s05 (withdraw-reserve drain counted twice), P06 r1be2bc-d01 (zero-snapshot over-claim),
  P09 r2380aa-s07 (Morpho stale full-exit strands holders). All 20 tests pass on unmodified code.
- Cost: 2.36M tokens (11 triage agents 2.07M, matcher 0.11M, Sentinel 0.18M); triage agents 133 agent-minutes.

## What it shows

- Forcing a test before dismissal does surface real missed bugs (about 15% of promotions are solid and new), but it
  promotes too much: duplicates, admin-only and README-excluded items, and items whose test does not show the stated
  mechanism.
- It did nothing for P04: the CL reward items were re-dismissed (real Algebra code does not compile offline; mocks used).

## Process problems found (Sentinel)

1. Duplicates of a run's own claims were promoted separately even when the note said "merge".
2. P01 tests reach masked code through a subclass that seeds storage (same effect as a storage poke): they prove the
   code path, not reachability.
3. README scope and known issues were not checked before promotion.
4. The matcher accepted matches on wording without checking that the item's own test shows the mechanism.

## Next (proposal only, needs TSK)

A narrower v2 would add, before promotion: merge into the run's existing claim when the root cause is the same; drop
if the README excludes it or lists it as known; privileged preconditions only when they are routine operation; the test
must show the stated mechanism without seeding storage. It would need a fresh unseen set; nothing here is evidence for it.
