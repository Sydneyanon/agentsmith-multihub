# Sentinel check: candidate S3 on real4 (paid-medium-s3-2026-12-12)

**Verdict: CONFIRMED_WITH_CAVEATS.** S3 fails for Opus and for Fable, on all seven conditions each. My own scorer reproduces scored.txt exactly.

## Integrity
- All 12 freeze hashes, the key hash (a07f6fe0…), all 93 set hashes and all 24 verdict hashes match.
- Git order holds: plan 17:29, set freeze 17:58, verdicts 18:10:49, key 18:10:58. Verdicts and key were committed 9 seconds apart by one session, so "key unread before scoring" rests on its word.
- Guard logs: 0 denied actions. Each judge read its packet and its cases, and wrote only its own verdict.json.
- Packets are the baseline plus one inserted section; the v5.2 known-issue section is byte-identical everywhere.

## Recomputed (mean of 3 runs; base / S2 / S3)
| Measure | Opus | Fable |
|---|---|---|
| Paid wrongly discarded (of 24) | 11.33 / 8.33 / 9.67 | 11.33 / 5.67 / 8.67 |
| Unpaid called payable (of 22) | 2.33 / 3.00 / 6.67 | 3.33 / 3.67 / 9.33 |
| Payable precision | 0.83 / 0.63 / 0.60 | 0.76 / 0.69 / 0.59 |
| Paid decided payable | 11.33 / 5.00 / 10.00 | 10.67 / 8.33 / 13.67 |
| Uncertain (needless) | 1.33 (1.33) / 19.67 (14.00) / 7.33 (4.33) | 3.00 (2.00) / 19.33 (13.67) / 3.00 (1.33) |
| Retained unpaid | 2.33 / 12.00 / 9.67 | 4.33 / 13.00 / 10.67 |
| Target-tag errors (union) | 3.67 / 4.33 / 6.00 | 3.67 / 3.00 / 6.00 |
| Overall pass (of 46) | 29.33 / 19.33 / 24.00 | 27.33 / 22.00 / 25.67 |

- Model comparison within S3: Fable better (26, 25, 26 against 24, 23, 25). score_s3.py follows PLAN.md. Small departures, none changing a number: no per-group uncertain figure is printed; the hard-set "within 1" test is one-sided.

## Key quality
- No key error. All 24 paid cases are Medium or High in the final judging report on that exact issue (23 Medium, 1 High). All 22 unpaid cases and their duplicate families are absent from it. Every finding.md matches its source file. The reasons for unpaid rulings come from summarising web fetches; I confirmed outcomes, not quotes.
- Three doubt flags are arguable (W20, W27, W38). Changing them alters no condition.
- real4 looks harder than it is. The two headline error counts ignore the doubt flag, and 13 of 46 cases carry it. W19, W43 and W07 (paid) and W37, W17, W45, W05, W24 and W08 (unpaid) were decided by facts outside the files. For W37 and W17 the README points against the ruling.
- On the 33 cases the files can decide, base discards about 8.5 of 20 paid. S3 still fails there: it pays 2.67 (Opus) and 3.67 (Fable) unpaid findings against 0.67 and 1.33, with precision 0.77 against 0.93 and 0.88.

## What S3 did
- The CANNOT TELL restriction turned doubt into wrong decisions. Of S2's 117 uncertain answers, 87 became decisions under S3: 41 right, 46 wrong. 30 of the wrong ones pay an unpaid finding, and 18 fall on cases where the key accepts uncertain.
- "A mechanism is evidence" (S5b) caused the new false payables W27, W24 and W38. Opus on W27: "S5b mechanism: a whole fee". With "a fact you cannot quote cannot be a ground for INVALID" it also caused W05 and W08.
- Blocklist: the verbatim rule fixed W21 for Fable (3 of 3 wrong to 0). Opus still rejects it, because the older token bullet lists blocklists as "invalid by default" and the new rule is not placed above it. The "another party harmed" sentence produced the false payable W31.
- decimals18: the only error is W17, which cannot be answered from the files. The tag has no paid case. W23 and W41 (paid mechanism cases) are discarded on scope and trusted-role reasoning in every arm; S3 did not change that.

## Hard set
- H02 fails in 2 of 3 runs for each model. Same cause as before: the window sentence is read as a technical condition the claim meets, so the item is called known.
- New: Fable's rate rose from 0 of 4 (v5.2) to 1 of 3 (S2) to 2 of 3 (S3), with an unchanged known-issue section. A signal at 3 runs, not a proof.
