# Paid-Medium S2: result on the frozen third set (real3, 43 cases)

**Result: FAIL for both models, on pre-registered condition 5 only. Sentinel CONFIRMED_WITH_CAVEATS: every number was recomputed independently and matches.**

Means over 3 runs: base -> S1 -> S2

| | Opus | Fable |
|---|---|---|
| paid wrongly discarded (/23) | 4.33 -> 1.33 -> 1.33 | 5.67 -> 0 -> 1.00 |
| unpaid wrongly payable (/20) | 3.00 -> 5.00 -> 2.00 | 4.00 -> 7.67 -> 5.67 |
| uncertain | 3.0 -> 14.0 -> 18.7 | 1.3 -> 10.7 -> 13.0 |
| human review workload (payable+uncertain) | 24.3 -> 34.3 -> 34.0 | 22.3 -> 38.3 -> 36.0 |
| retained unpaid | 5.7 -> 12.7 -> 12.3 | 5.0 -> 15.3 -> 14.0 |
| known-issue K pass (/8) | 5 -> 4.67 -> 5 | 5 -> 5 -> 5 |
| target-tag errors, S1 -> S2 | 3.33 -> 1.67 | 3.00 -> 2.33 |

- Condition 5: the hard-set H02 "known" error appeared in Opus runs 2/3 (1 allowed; v5.2 had 2/4) and in Fable runs 1/3 (0 allowed). Sentinel: weak evidence, not distinguishable from chance, and on the axis S2 does not govern. The pre-registered rule stands as written: FAIL.
- Real cost: the gain is bought mostly by not deciding. About 80% of items need a person, against about 55% under base. Cause: S5b, "an unshown loss gives CANNOT TELL".
- Not fixed: Z11 (token blocklist). The sentence kept from S1, "a token the README names is supported with all its real behaviour", drives it. Z07 (paid) is discarded in every S2 run; S5c made this worse.
- Not tested: real3 has no token above 18 decimals, and S1 already made 0 off-chain errors here. Two of the three fixes are therefore unproven on this set.
- Isolation: 24/24 runs had no denial, no outside read, and one write each (own verdict.json). Git order: plan, freeze, verdicts, then key.
- No key errors found. Z12 and Z19 cannot be decided from the case files.
- Fable is better than Opus under S2 (pass counts 31/27/30 against 28/27/25).

Nothing was registered, promoted, merged or deployed. real3 is now tuned_on for any S3.
