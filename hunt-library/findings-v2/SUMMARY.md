# Findings library v2: size by bug type

Built 8 Dec 2026. Study line: contests ended on or before 2025-12-31 (TSK decision 29). The loader refuses the hold-out contests (`holdout/HOLDOUT.json`), the excluded contests and reserved names.

- Accepted High/Medium findings: **7637** from 590 contests (Code4rena 4758, Sherlock 2879), contest end dates 2021-04-07 to 2025-12-14.
- Rejected submissions (Sherlock judging repos, 60 contests): **2856**. These are raw rejected reports: duplicates and low-effort ones are in there too.
- Bug type = keyword taxonomy over title and summary (`scripts/bug_classes.py`, 25 classes). A finding can carry up to four classes; the table counts the primary one. It is a sort order for retrieval, not a verified label.
- The 731 hand-tagged v1 rows keep their promise pattern. A classifier trained on them was too weak to sort the rest (exact pattern 45%, family 64% in cross-validation) and is kept only as a hint.
- Precision filter (accepted vs rejected, Sherlock only): {"accepted": 2879, "rejected": 2856, "auc_by_contest_cv": 0.858, "auc_titles_only": 0.803, "base_rate_accepted": 0.502, "accepted_share_in_top_quarter": 0.902}. text only. Accepted rows come from published reports and rejected rows from raw submissions, so part of the score is writing style and layout, not bug quality; the titles-only number is the fairer one. Rejected submissions also include plain duplicates and low-effort reports. Use to rank claims, never to delete them.

| Bug type | Accepted | High | Medium | Rejected | Also tagged (secondary) |
|---|---|---|---|---|---|
| Other / not matched by any keyword | 1458 | 440 | 1018 | 794 | 0 |
| Reward accounting | 778 | 232 | 546 | 124 | 363 |
| Governance, voting, timelock | 496 | 156 | 340 | 125 | 429 |
| Liquidation and bad debt | 459 | 173 | 286 | 56 | 142 |
| Fee calculation and collection | 432 | 114 | 318 | 133 | 277 |
| Denial of service, stuck funds, gas | 404 | 108 | 296 | 147 | 451 |
| Oracle and price manipulation | 347 | 86 | 261 | 73 | 113 |
| AMM, ticks, liquidity positions | 299 | 112 | 187 | 25 | 468 |
| Slippage, deadline, front-running | 278 | 80 | 198 | 67 | 147 |
| Time, periods, epochs, ordering | 261 | 89 | 172 | 111 | 381 |
| Pause, blacklist and restriction bypass | 235 | 49 | 186 | 98 | 317 |
| Initialisation, upgrades, storage | 232 | 73 | 159 | 201 | 342 |
| Bridges and cross-chain messages | 210 | 64 | 146 | 31 | 187 |
| Withdrawal queues and exits | 196 | 88 | 108 | 41 | 210 |
| Interest accrual and index updates | 191 | 58 | 133 | 43 | 191 |
| Unchecked or unsafe external calls | 183 | 55 | 128 | 133 | 189 |
| Rounding and precision loss | 175 | 42 | 133 | 76 | 145 |
| Non-standard token behaviour | 164 | 27 | 137 | 127 | 220 |
| Internal accounting drift | 152 | 59 | 93 | 31 | 316 |
| Signatures, permits, replay | 141 | 39 | 102 | 33 | 60 |
| Decimals and unit mismatch | 133 | 48 | 85 | 67 | 148 |
| Re-entrancy and callbacks | 119 | 58 | 61 | 98 | 62 |
| Overflow, underflow, unsafe casts | 113 | 28 | 85 | 100 | 173 |
| Missing or wrong access control | 112 | 53 | 59 | 97 | 131 |
| Share inflation / first depositor | 38 | 21 | 17 | 1 | 13 |
| Guard / validation covers only some arguments | 31 | 12 | 19 | 24 | 54 |
