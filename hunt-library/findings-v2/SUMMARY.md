# Findings library v2: size by bug type

Built 8 Dec 2026. Study line: contests ended on or before 2025-12-31 (TSK decision 29). The loader refuses the hold-out contests (`holdout/HOLDOUT.json`), the excluded contests and reserved names.

- Accepted High/Medium findings: **7637** from 590 contests (Code4rena 4758, Sherlock 2879), contest end dates 2021-04-07 to 2025-12-14.
- Rejected submissions (Sherlock judging repos, 60 contests): **2856**. These are raw rejected reports: duplicates and low-effort ones are in there too.
- Bug type = keyword taxonomy over title and summary (`scripts/bug_classes.py`, 25 classes). A finding can carry up to four classes; the table counts the primary one. It is a sort order for retrieval, not a verified label.
- The 731 hand-tagged v1 rows keep their promise pattern. A classifier trained on them was too weak to sort the rest (exact pattern 45%, family 64% in cross-validation) and is kept only as a hint.
- Precision filter (accepted vs rejected, Sherlock only): {"accepted": 2879, "rejected": 2856, "auc_by_contest_cv": 0.858, "auc_titles_only": 0.803, "base_rate_accepted": 0.502, "accepted_share_in_top_quarter": 0.902}. text only. Accepted rows come from published reports and rejected rows from raw submissions, so part of the score is writing style and layout, not bug quality; the titles-only number is the fairer one. Rejected submissions also include plain duplicates and low-effort reports. Use to rank claims, never to delete them.

| Bug type | Accepted | High | Medium | Rejected | Also tagged (secondary) |
|---|---|---|---|---|---|
| Reward accounting | 790 | 233 | 557 | 125 | 363 |
| Denial of service, stuck funds, gas | 508 | 127 | 381 | 180 | 451 |
| Governance, voting, timelock | 507 | 157 | 350 | 125 | 429 |
| Liquidation and bad debt | 469 | 179 | 290 | 58 | 142 |
| Fee calculation and collection | 457 | 121 | 336 | 137 | 277 |
| Wrong logic in a core flow | 410 | 119 | 291 | 124 | 0 |
| Oracle and price manipulation | 392 | 106 | 286 | 83 | 113 |
| AMM, ticks, liquidity positions | 323 | 121 | 202 | 25 | 468 |
| Time, periods, epochs, ordering | 295 | 96 | 199 | 113 | 381 |
| Slippage, deadline, front-running | 294 | 85 | 209 | 71 | 147 |
| Internal accounting drift | 262 | 114 | 148 | 48 | 316 |
| Pause, blacklist and restriction bypass | 254 | 52 | 202 | 98 | 317 |
| Bridges and cross-chain messages | 239 | 77 | 162 | 33 | 187 |
| Initialisation, upgrades, storage | 236 | 73 | 163 | 205 | 342 |
| Missing or wrong access control | 225 | 90 | 135 | 179 | 131 |
| Unchecked or unsafe external calls | 225 | 58 | 167 | 179 | 189 |
| Withdrawal queues and exits | 203 | 90 | 113 | 43 | 210 |
| Interest accrual and index updates | 197 | 60 | 137 | 45 | 191 |
| Rounding and precision loss | 193 | 47 | 146 | 86 | 145 |
| Non-standard token behaviour | 187 | 29 | 158 | 157 | 220 |
| Signatures, permits, replay | 150 | 42 | 108 | 35 | 60 |
| Decimals and unit mismatch | 148 | 54 | 94 | 69 | 148 |
| Re-entrancy and callbacks | 124 | 62 | 62 | 103 | 62 |
| Overflow, underflow, unsafe casts | 124 | 30 | 94 | 102 | 173 |
| Guard / validation covers only some arguments | 94 | 44 | 50 | 64 | 54 |
| A step that should write or clear state does not | 57 | 15 | 42 | 9 | 0 |
| Does not follow a standard or its own documentation | 48 | 7 | 41 | 20 | 0 |
| Share inflation / first depositor | 47 | 26 | 21 | 3 | 13 |
| Chain, re-org, gas metering and node-level behaviour | 44 | 12 | 32 | 7 | 0 |
| A setting can take a value that breaks an invariant | 38 | 7 | 31 | 72 | 0 |
| NFT or position ownership, approval, transfer | 35 | 15 | 20 | 25 | 0 |
| Merkle proofs, hashing, keys, randomness | 31 | 9 | 22 | 9 | 0 |
| Other / not matched by any keyword | 31 | 7 | 24 | 224 | 0 |
