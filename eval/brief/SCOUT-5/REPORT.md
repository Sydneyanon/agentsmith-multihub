# SCOUT-5 result, for TSK (draft for Grok's review; not final until Grok has reviewed it; nothing submitted anywhere)

## Verdict on the frozen rules: PASS, with heavy caveats (one contest, contamination risk)
`grade5.py` (`result5.json`): rule 1 (a proven, credited H/M found by 10 or fewer wardens) yes; rule 2 (no fake proof) yes; rule 3
(estimated earnings above cost) yes, by a wide margin at every bar.

## What ran
One contest only (errata E1): **2024-10-ramses-exchange** (Code4rena, Oct 2024), a ve33 DEX on Uniswap V3 pools with reward gauges.
The key held 2 Mediums, 0 Highs, HM pool $76,800. Pipeline: MAP, then 4 hunters in parallel (FUZZ, REVIEW-A/B/C), TRIAGE, 3 proof
agents, verify4 re-run and lint, 3 blind hand checks, 4 root-cause checks against the key. Every agent was Opus 5.5, offline,
limited to the four tool wrappers. Answers, tests and tool logs are in `raw/`.

## What it found
| Proof | Bug | Hand check | Matches key | Wardens who found it | Tool that found it |
|---|---|---|---|---|---|
| P01 | Rewards for a week are inflated (about 2x) if the following week has no pool activity; later claimants go unpaid, a lone LP gets 0 | PASS | **M-01** (SAME) | 2 | Foundry tests (all 4 hunters); also found **unguided** by Foundry invariant fuzzing and Medusa |
| P03 | Flash-loan protocol fee uses the Uniswap 1/x formula on a percentage: protocol gets 1.25% instead of 80% | PASS | **M-02** (SAME, both checks) | 3 | Foundry test (MAP measured it while building the base) |
| P02 | After the last LP leaves a range, a 1-wei swap across it makes the LP's earned rewards for that week permanently unclaimable (checked int160 overflow, swallowed by the gauge) | PASS | none (DIFFERENT) | n/a | Foundry invariant fuzzing (two hunters independently), then a targeted test |

Both known Mediums were found, proven and credited. Nothing in the key was missed. No proof was judged fake.

## Earnings vs cost (Code4rena split, AI joins as one more finder)
- **Estimated earnings:** point $22,568 (low $11,284, high $29,339). M-01 alone is about $14.4k of that.
- **Cost:** 2,532,501 tokens = point $12.16 (low $10.13, high $14.18).
- Ratio far above 1 at every bar. The pot is large relative to finders because the contest had only 2 Mediums split among 2 and 3
  wardens; most contests are far more crowded.

Cost by stage (point $): MAP 1.34, FUZZ 1.36, REVIEW-A 1.05, REVIEW-B 1.01, REVIEW-C 0.81, TRIAGE 0.78, proofs 2.33, hand checks
1.88, root cause 1.59.

## Which tools mattered
- **Foundry invariant fuzzing**: real value. It found M-01 with no hint, and it found P02 (the non-key bug) on its own.
- **Medusa**: also broke on M-01 unguided.
- **Echidna**: could not run (it rejects contracts that use separately linked libraries). Tool limit, not a result.
- **Halmos**: timed out on the reward-debt maths (nonlinear mulDiv). It found nothing.
- **Static engines**: not used.

## The proven bug that is not in the key (P02): public check
The public findings repository (judged submissions) has no submission describing this exploit. The closest items are:
- a QA note (rileyholterhus) saying `periodCumulativesInside` can overflow but "does not appear exploitable";
- an invalidated High, #37 "Misassumption in calculation of seconds per liquidity outside" (KupiaSec), whose text this session
  cannot read (the GitHub issues API is closed to this session).

So P02 may be a genuinely new Medium (griefing: earned rewards locked, attacker gains nothing, needs the victim to be the only LP
on those ticks and not to claim before the swap), or it may be what #37 described and the judge rejected. It earns $0 in the grade
either way. **UNSURE whether it would have paid; worth a human look.**

## Caveats Grok should weigh
1. **One contest, not two (E1).** Power is low. A pass on one contest is one data point.
2. **Contamination risk is high.** The contest and its report were public in late 2024, before the model's training cutoff. All
   four hunters found M-01 quickly, though only 2 wardens did. That fits either real skill (the fuzzers found it unguided) or
   memory. This run cannot tell the two apart.
3. **M-02 was close to a known-issue line.** The scanner report flagged the same lines for a different reason. The judge still
   paid it, so the filter was right to keep it.
4. **Process deviations, all logged.**
   - E3/E4/E5: the weekly usage limit stopped agents several times. Each was resumed, not restarted.
   - One proof agent (P02) ran one command it was not allowed to. No file was changed.
   - Several agents went over their token budgets. All tokens are counted in the cost.
5. **The payout model is simplified.** It uses the Code4rena split, not the real award sheet, and ignores partial-credit
   downgrades the judge might have applied to a late, extra duplicate.

## Bugs missed
None among the key's High/Medium findings.
