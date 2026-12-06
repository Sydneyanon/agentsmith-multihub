# SCOUT-1 result (graded 2026-12-06, recorded on TSK's word)

Grader: `python3 -I scripts/scout/grade.py eval/brief/SCOUT-1/sample.json eval/brief/SCOUT-1/answers eval/brief/SCOUT-1/result.json` (frozen, `prereg.json`). All 33 scout attempts and all 11 arm-E answers present; no retries; no attempt over 200k tokens.

## Primary (pre-registered): hit@5, M vs E, exact two-sided McNemar over 94 locations

| arm | hits | only this arm |
|---|---|---|
| E (engines) | 18 | 3 |
| M (three scouts merged) | 49 | 34 |

p = 1.2e-7, c > b. **PASS.**

## Secondary (reported, no decision)

- hit@3, M vs E: 31 vs 10 (p = 0.00075).
- S3 vs E: hit@5 45 vs 18 (p = 1.4e-6); hit@3 30 vs 10 (p = 0.00054).
- Scouts against each other, hit@5: S1 45, S2 48, S3 45. S1 vs S2 p = 0.58; S2 vs S3 p = 0.51; S1 vs S3 p = 1.0. No tool effect is shown.
- False suspects in the top 5: E 35, S1 18, S2 18, S3 21, M 18.
- Clustering check: M hits more than E on 9 projects, E more on 0, 2 ties; sign test p = 0.0039. Not driven by one or two projects.
- Tokens: 3,670,384 over 33 attempts (`raw/usage.tsv`), largest 154,769.

## Reading

- VALIDATED on development data: AI scouts point at known bug locations far better than the engines' ranking.
- Not DEMONSTRATED: the contests are public and from 2021-22, so recall from training cannot be ruled out (stated limit, §8). Replication on 2026 code is the test.
- The map and checklist made no measurable difference, and the three scouts overlapped heavily, so merging added little (M 49 vs best single scout 48).
- A top 5 reaches about half of the known locations at best. SCOUT-2 (decision 32) measures coverage with an unranked anomaly sweep and split lenses.
