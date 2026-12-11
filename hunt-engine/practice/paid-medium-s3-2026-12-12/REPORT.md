# Paid-Medium S3: result on the frozen fourth set (real4, 46 cases)

**Result: FAIL for both models on all seven pre-registered conditions. Sentinel CONFIRMED_WITH_CAVEATS: independent
rescoring is identical; 0 key errors.**

Means over 3 runs, base / S2 / S3:

| | Opus | Fable |
|---|---|---|
| wrongly discarded paid (/24) | 11.33 / 8.33 / 9.67 | 11.33 / 5.67 / 8.67 |
| incorrect payable (/22) | 2.33 / 3.00 / 6.67 | 3.33 / 3.67 / 9.33 |
| payable precision | 0.83 / 0.63 / 0.60 | 0.76 / 0.69 / 0.59 |
| paid decided payable | 11.3 / 5.0 / 10.0 | 10.7 / 8.3 / 13.7 |
| uncertain | 1.3 / 19.7 / 7.3 | 3.0 / 19.3 / 3.0 |
| review workload (payable+uncertain) | 15 / 28 / 24 | 17 / 31 / 26 |

- S3 cut uncertainty as designed, but of S2's 117 uncertain answers that S3 turned into decisions (87), 46 were
  wrong; 30 of those paid an unpaid finding. Cause (Sentinel, quoting the text): S5b "a mechanism is evidence ... a
  whole reward, fee or yield ... a share of a pool" (W24, W27, W38), with S3 "a fact you cannot quote ... cannot be a
  ground for INVALID" (W05, W08).
- Blocklist rule: fixed W21 for Fable (3/3 wrong -> 0); Opus still follows the older "blocklists invalid by default"
  bullet; the "another party harmed" sentence produced a false payable (W31). decimals18: only error W17, not decidable
  from the files; no paid case exists. Mechanism: W23/W41 discarded on scope/trusted-role reasoning in every arm.
- Hard set: H02 again (Opus 2/3, Fable 2/3), same cause. Fable's H02 rate rose 0/4 (v5.2) -> 1/3 (S2) -> 2/3 (S3)
  with a byte-identical known-issue section: a signal, not proof.
- real4 is hard partly by design: 13 of 46 cases turn on facts outside the files (doubt_allowed). On the 33
  file-decidable cases S3 still pays 2.67 (Opus) / 3.67 (Fable) unpaid findings against 0.67 / 1.33 for base.
- Isolation: 24/24 clean. Git order: plan, set freeze, verdicts, key (verdicts and key 9 s apart, one session).

Conclusion: neither S2 nor S3 beats the v5.2 baseline on decision quality on this set. Nothing registered, promoted,
merged or deployed. real4 is now tuned_on.
