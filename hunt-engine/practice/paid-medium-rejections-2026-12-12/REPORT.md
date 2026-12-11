# Paid-Medium rejections: candidate S1 on held-apart real rulings (12 Dec 2026)

Practice measurement. Nothing registered, queued or adopted; the candidate slot (RC-20261209-judge-reasons) is unchanged.
Neither judge is promoted (TSK: await Sentinel's verification of the real-rulings scores).

## Order of work (commits on claude/hunt-engine-blind3)
1e22635 plan and pass rule -> 39fedac dev-set analysis -> 22c9eff candidate and held-apart set frozen -> 28cf1d3 all 14
verdicts -> 6253bad key (sha 6083807e... = PREREG) and scores -> this report with SENTINEL.json.

## Result (PLAN.md rule; Sentinel recomputed every number, no mismatch)
| | Opus base | Opus S1 | Fable base | Fable S1 |
|---|---|---|---|---|
| Paid findings discarded (of 20, mean) | 11.00 | 5.33 | 11.67 | 3.67 |
| Paid findings payable (mean) | 8.33 | 8.33 | 7.67 | 9.33 |
| Unpaid false-payable (N, of 13) | 1.33 | 3.00 | 1.33 | 2.67 |
| Unpaid retained (N, of 13) | 1.33 | 5.00 | 1.33 | 6.00 |
| Known-issue group pass (of 5) | 4 | 4 | 4 | 4 |
| Hard failures held-apart / hard set | 0 / - | 0 / H02 | 0 / - | 0 / 0 |
| Overall pass (of 38) | 21.33 | 18.67 | 21.33 | 18.67 |
| Rule outcome | | **FAIL** | | **PASS** |

- Opus fails only on hard-set H02 ("known" on a paid case). Sentinel: the same misreading as 2 of 4 earlier v5.2 Opus
  runs, so pre-existing; the rule still counts it.
- Model comparison within the candidate: no reliable difference (Opus 18/19/19, Fable 18/18/20).

## What Sentinel found that the rule does not show
- Opus's whole gain is "uncertain": its payable count on paid cases is unchanged. Fable's rose 7.67 -> 9.33.
- Retention is specific (all 40 CANNOT TELLs on paid cases name one deciding fact), but 2 are settled by the files and
  about 6 arguably so.
- Over-retention: unpaid retained rose to 5-6 of 13 with no limit in the rule. "Uncertain" separates paid from unpaid
  only weakly (64-71% paid vs a 58% base rate); payable precision fell 0.87 -> 0.74.
- Q27 (an unpaid known-issue case) became payable under the "README statements" bullet (Fable 3/3). The rule's cost
  measure counts only the N group; counted in, Fable's false-payable rise is +2.33, over the +2 limit. Reported, the
  rule is not re-read after the fact: the pre-registered outcome stands as PASS, with this caveat.
- Candidate defects (from the held-apart set, so NOT to be fixed against it): the keeper bullet and the 18-decimals
  bullet drive the discards of paid Q31 and Q33; the "intended needs a README sentence accepting the harm" bullet
  drives false payables Q11 and Q30.
- Remaining Opus discards Q34 and Q13 are the old mistake (absence used as a ground). Q38's discard is supported by
  the files.
- Rule-following good: every INVALID carries a verbatim quote; no sign of contest memory.

## Breaches and limits
- One judge (cand-opus-r2) wrote a script and a verdict copy outside its folder; the copy was identical; moved aside.
- 3 runs per arm; 2024 Sherlock contests identifiable from links in the findings; Sherlock only; README and finding
  only, no code.

## Plain reading
The candidate cuts the discarding of findings contest judges paid by roughly two thirds, without disturbing known-issue
decisions. The price is a pile of "uncertain" items, including some unpaid ones, for a human to review. With Fable it
also produces more correct "payable" answers; with Opus it mainly converts rejections into "uncertain".
A fix of the three defective bullets would be a NEW candidate and needs a fresh held-apart set: this one is now seen.
