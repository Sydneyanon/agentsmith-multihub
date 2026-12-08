# Findings library v2: size by bug type

Built 8 Dec 2026. Study line: contests ended on or before 2025-12-31 (TSK decision 29). The loader refuses the hold-out contests (`holdout/HOLDOUT.json`), the excluded contests and reserved names.

- Accepted High/Medium findings: **7425** from 566 contests (Code4rena 4546, Sherlock 2879), contest end dates 2021-04-07 to 2025-12-14.
- Rejected submissions (Sherlock judging repos, 60 contests): **2856**. These are raw rejected reports: duplicates and low-effort ones are in there too.
- Bug type = keyword taxonomy over title and summary (`scripts/bug_classes.py`, 25 classes). A finding can carry up to four classes; the table counts the primary one. It is a sort order for retrieval, not a verified label.
- The 731 hand-tagged v1 rows keep their promise pattern. A classifier trained on them was too weak to sort the rest (exact pattern 45%, family 63% in cross-validation) and is kept only as a hint.
- Precision filter (accepted vs rejected, Sherlock only): {"accepted": 2879, "rejected": 2856, "auc_by_contest_cv": 0.858, "auc_titles_only": 0.803, "base_rate_accepted": 0.502, "accepted_share_in_top_quarter": 0.902}. text only. Accepted rows come from published reports and rejected rows from raw submissions, so part of the score is writing style and layout, not bug quality; the titles-only number is the fairer one. Rejected submissions also include plain duplicates and low-effort reports. Use to rank claims, never to delete them.

| Bug type | Accepted | High | Medium | Rejected | Also tagged (secondary) |
|---|---|---|---|---|---|
| Other / not matched by any keyword | 1428 | 432 | 996 | 794 | 0 |
| Reward accounting | 755 | 226 | 529 | 124 | 346 |
| Governance, voting, timelock | 465 | 150 | 315 | 125 | 400 |
| Liquidation and bad debt | 459 | 173 | 286 | 56 | 142 |
| Fee calculation and collection | 419 | 113 | 306 | 133 | 274 |
| Denial of service, stuck funds, gas | 393 | 101 | 292 | 147 | 435 |
| Oracle and price manipulation | 343 | 86 | 257 | 73 | 111 |
| AMM, ticks, liquidity positions | 282 | 108 | 174 | 25 | 442 |
| Slippage, deadline, front-running | 265 | 78 | 187 | 67 | 142 |
| Time, periods, epochs, ordering | 250 | 82 | 168 | 111 | 365 |
| Pause, blacklist and restriction bypass | 227 | 48 | 179 | 98 | 307 |
| Initialisation, upgrades, storage | 225 | 72 | 153 | 201 | 332 |
| Bridges and cross-chain messages | 206 | 63 | 143 | 31 | 180 |
| Withdrawal queues and exits | 192 | 86 | 106 | 41 | 206 |
| Interest accrual and index updates | 190 | 58 | 132 | 43 | 190 |
| Unchecked or unsafe external calls | 181 | 54 | 127 | 133 | 184 |
| Rounding and precision loss | 167 | 41 | 126 | 76 | 140 |
| Non-standard token behaviour | 162 | 27 | 135 | 127 | 216 |
| Internal accounting drift | 150 | 59 | 91 | 31 | 309 |
| Signatures, permits, replay | 135 | 37 | 98 | 33 | 57 |
| Decimals and unit mismatch | 128 | 47 | 81 | 67 | 145 |
| Re-entrancy and callbacks | 117 | 57 | 60 | 98 | 60 |
| Overflow, underflow, unsafe casts | 112 | 28 | 84 | 100 | 167 |
| Missing or wrong access control | 106 | 49 | 57 | 97 | 127 |
| Share inflation / first depositor | 38 | 21 | 17 | 1 | 12 |
| Guard / validation covers only some arguments | 30 | 12 | 18 | 24 | 51 |
