# Sentinel check: paid-Medium S2 on real3 (11 Dec 2026)
**Verdict: CONFIRMED_WITH_CAVEATS.** The experimenter's numbers are right. S2 fails the pre-set rule for both models, but the reason it fails is weak, and the conditions it passes hide a real problem.

## Integrity: clean
- All frozen hashes match: 11 plan files, 9 run files, 87 case files, the answer key (8c492ddf...). Each candidate packet is the base packet plus one section.
- Git order is correct: plan and candidate (11:32), set hashes and packets (11:41), verdicts (11:53:44), key (11:53:58).
- Guard logs, all 24 runs: no denied action, no read outside the run's folder, one write each (its own verdict.json).
- Not checkable: which model ran each judge (agent files say "inherit"). Case files are in git as hashes only.

## Recompute: no disagreement
My own scorer, written from PLAN.md, reproduces every figure in scored.txt.

| Mean of 3 runs | Opus base / S1 / S2 | Fable base / S1 / S2 |
|---|---|---|
| Paid wrongly discarded | 4.33 / 1.33 / 1.33 | 5.67 / 0.00 / 1.00 |
| Unpaid wrongly payable | 3.00 / 5.00 / 2.00 | 4.00 / 7.67 / 5.67 |
| Uncertain | 3.00 / 14.00 / 18.67 | 1.33 / 10.67 / 13.00 |
| Items to review (of 43) | 24.3 / 34.3 / 34.0 | 22.3 / 38.3 / 36.0 |
| Retained unpaid | 5.67 / 12.67 / 12.33 | 5.00 / 15.33 / 14.00 |
| Known-issue (of 8) | 5.00 / 4.67 / 5.00 | 5.00 / 5.00 / 5.00 |

- Conditions 1, 2, 3, 4 and 6 hold for both models. Condition 5 fails for both: on the hard set, H02 was called "known" in 2 of 3 Opus runs (1 allowed) and 1 of 3 Fable runs (0 allowed).
- Model comparison by the rule: Fable better (31, 27, 30 against 28, 27, 25). The scorer departs from the plan in small ways, none of which changes a number: no per-group uncertainty, a one-sided "within 1" test, and hard-set B scored on the decision only.

## Disputed cases
- **H02**: the judges' own reasoning on the known-issue rules, which S2 does not touch. The case is ambiguous by design. 2/3 against 2/4 (Opus) and 1/3 against 0/4 (Fable) cannot be told from chance.
- **Z07** (paid, all 6 S2 runs discard): the finding shows no loss, so the files alone support "invalid". S2's "face value first" rule (S5c) made this worse than S1, where 4 runs said uncertain.
- **Z11** (token error): caused by an S2 sentence kept from S1, "A token the README names is supported with all its real behaviour". S2 lacks Sherlock's rule that a blocklist hurting only the blocked user is invalid. Z40 has the same gap.
- **Z01**: key right (user mistake). S5c fixed 3 of 6 runs; the rest overrode it because the finding quotes a protocol comment.
- **Z43, Z17**: errors come from S2 sentences (README-statement rule; "likelihood does not decide validity").
- **Z09, Z22, Z20, Z35**: the judge misapplied the rules. **Z12, Z19**: not decidable from the files. Z12's known-issue ground was matched by no run in any arm. No outright key error found.

## Does S2 overuse "uncertain"? Yes
- Opus under S2 gives a plain "payable" on 13.3 of 23 paid findings (base 18.3) and a plain "not payable" on 7.7 of 20 unpaid (base 14.3). 11.7 of Opus's 18.7 uncertain answers are on cases the key says the files settle. Fable: 7.0 of 13.0.
- Main cause is the new S5b sentence: "a loss the finding asserts without path or size ... gives CANNOT TELL, not VALID". Judges now ask for a size even where the path is shown. The low "paid discarded" figure is bought mostly by not deciding. A person would review about 80% of all items.

## Other caveats
- Conditions 2 and 3 compare with S1, not base. Against base, retained unpaid items more than double.
- Two of the three fixes were not tested: S1 already made no off-chain errors, and real3 has no token above 18 decimals.
- Fable passes condition 1 exactly at the limit and condition 2 by 0.33. Judges could see their arm in the folder path. No answer leak found.
