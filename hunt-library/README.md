# Promises library v1 (bug-hunting)

Built 2026-12-08 (Sydney) on the box. Read-only use of public sources; nothing committed, pushed, submitted or sent.

## Files

- `findings.jsonl`: one row per High/Medium finding (731 rows) with contest, platform, end date, protocol type, finding id, title, severity, finder count, payout (always null, see gaps), the broken promise in plain English, root-cause tag, trigger, generic invariant template, tool hint, and source URL.
- `promises.md`: promise patterns grouped by protocol type, ranked within each type.
- `promises.json`: machine-readable version (pattern catalogue, per-type rankings, global ranking) for hunters and fuzz-harness generation.
- `checklist.md`: top 30 promises across all types to check first on any new target.
- `scripts/`: the parsers and builders used (re-runnable).

## Train/test split rule

- **Included (training library):** only contests that **ended before 2025-06-01**.
- **Held out:** contests ending on or after 2025-06-01 are reserved for future testing. None of their findings were read. (Contest *lists* with end dates were used only to check eligibility.)
- **Excluded entirely (already used as tests):** `2024-02-althea-liquid-infrastructure`, `2024-10-ramses-exchange`.

## Sources

- Code4rena report pages `https://code4rena.com/reports/<contest>`: H/M sections, titles, and the "Submitted by X, also found by Y, Z" finder lists. End dates from the `end_time` embedded in each report page, cross-checked against the embedded data on `https://code4rena.com/reports`.
- Sherlock judging repos `https://github.com/sherlock-audit/<contest>-judging`, file `README.md`: "# Issue H-n / M-n" blocks with "Found by" lists and a "Source:" link to the judging issue. End dates from Sherlock's public contest list (`https://mainnet-contest.sherlock.xyz/contests`).
- Finder counts for 50 NOYA (C4 2024-04) findings: the report only names the submitter and links "View additional reports submitted by other wardens" to a GitHub label search. The duplicate issues under that label were counted via the GitHub API (satisfactory duplicates only) and stored as `duplicate_submissions_upper_bound`.

## Contests (41)

| Protocol type | Platform | Contest | End date | High | Medium | Findings | End-date source |
|---|---|---|---|---|---|---|---|
| AMM/DEX & concentrated liquidity | Code4rena | 2023-08-goodentry | 2023-08-07 | 6 | 8 | 14 | https://code4rena.com/reports/2023-08-goodentry |
| AMM/DEX & concentrated liquidity | Code4rena | 2024-01-salty | 2024-01-30 | 6 | 31 | 37 | https://code4rena.com/reports/2024-01-salty |
| AMM/DEX & concentrated liquidity | Sherlock | 2024-06-magicsea | 2024-07-11 | 7 | 9 | 16 | Sherlock contest id 437 |
| AMM/DEX & concentrated liquidity | Sherlock | 2024-06-velocimeter | 2024-07-25 | 9 | 9 | 18 | Sherlock contest id 442 |
| NFT/marketplace/launchpad | Code4rena | 2023-04-caviar | 2023-04-13 | 3 | 17 | 20 | https://code4rena.com/reports/2023-04-caviar |
| NFT/marketplace/launchpad | Code4rena | 2024-01-renft | 2024-01-18 | 7 | 16 | 23 | https://code4rena.com/reports/2024-01-renft |
| NFT/marketplace/launchpad | Code4rena | 2024-04-gondi | 2024-04-16 | 17 | 20 | 37 | https://code4rena.com/reports/2024-04-gondi |
| NFT/marketplace/launchpad | Sherlock | 2025-02-rova | 2025-02-19 | 0 | 2 | 2 | Sherlock contest id 498 |
| bridges/cross-chain | Code4rena | 2023-03-zksync | 2023-03-19 | 1 | 5 | 6 | https://code4rena.com/reports/2023-03-zksync |
| bridges/cross-chain | Code4rena | 2023-07-axelar | 2023-07-21 | 2 | 10 | 12 | https://code4rena.com/reports/2023-07-axelar |
| bridges/cross-chain | Code4rena | 2023-11-zetachain | 2023-12-18 | 14 | 34 | 48 | https://code4rena.com/reports/2023-11-zetachain |
| bridges/cross-chain | Code4rena | 2024-08-chakra | 2024-09-12 | 14 | 12 | 26 | https://code4rena.com/reports/2024-08-chakra |
| governance/voting-escrow | Code4rena | 2023-03-aragon | 2023-03-10 | 0 | 4 | 4 | https://code4rena.com/reports/2023-03-aragon |
| governance/voting-escrow | Code4rena | 2023-06-llama | 2023-06-14 | 2 | 3 | 5 | https://code4rena.com/reports/2023-06-llama |
| governance/voting-escrow | Code4rena | 2023-08-verwa | 2023-08-10 | 8 | 3 | 11 | https://code4rena.com/reports/2023-08-verwa |
| lending/borrowing | Code4rena | 2023-05-ajna | 2023-05-11 | 11 | 14 | 25 | https://code4rena.com/reports/2023-05-ajna |
| lending/borrowing | Code4rena | 2023-12-initcapital | 2023-12-21 | 3 | 12 | 15 | https://code4rena.com/reports/2023-12-initcapital |
| lending/borrowing | Code4rena | 2024-02-wise-lending | 2024-03-11 | 5 | 17 | 22 | https://code4rena.com/reports/2024-02-wise-lending |
| lending/borrowing | Code4rena | 2024-06-size | 2024-07-02 | 4 | 13 | 17 | https://code4rena.com/reports/2024-06-size |
| lending/borrowing | Sherlock | 2024-08-sentiment-v2 | 2024-08-24 | 3 | 23 | 26 | Sherlock contest id 349 |
| liquid staking/restaking | Code4rena | 2023-04-eigenlayer | 2023-05-04 | 2 | 2 | 4 | https://code4rena.com/reports/2023-04-eigenlayer |
| liquid staking/restaking | Code4rena | 2023-11-kelp | 2023-11-15 | 3 | 2 | 5 | https://code4rena.com/reports/2023-11-kelp |
| liquid staking/restaking | Code4rena | 2024-04-renzo | 2024-05-08 | 8 | 14 | 22 | https://code4rena.com/reports/2024-04-renzo |
| liquid staking/restaking | Code4rena | 2024-07-karak | 2024-07-30 | 4 | 5 | 9 | https://code4rena.com/reports/2024-07-karak |
| perps/derivatives | Sherlock | 2023-02-gmx | 2023-03-24 | 21 | 38 | 59 | Sherlock contest id 6 |
| perps/derivatives | Code4rena | 2023-08-dopex | 2023-09-06 | 9 | 20 | 29 | https://code4rena.com/reports/2023-08-dopex |
| perps/derivatives | Code4rena | 2023-11-panoptic | 2023-12-11 | 2 | 5 | 7 | https://code4rena.com/reports/2023-11-panoptic |
| perps/derivatives | Code4rena | 2024-05-predy | 2024-06-14 | 4 | 8 | 12 | https://code4rena.com/reports/2024-05-predy |
| stablecoins/CDP | Code4rena | 2023-04-frankencoin | 2023-04-19 | 6 | 15 | 21 | https://code4rena.com/reports/2023-04-frankencoin |
| stablecoins/CDP | Code4rena | 2023-10-opendollar | 2023-10-25 | 2 | 15 | 17 | https://code4rena.com/reports/2023-10-opendollar |
| stablecoins/CDP | Code4rena | 2023-10-ethena | 2023-10-30 | 0 | 4 | 4 | https://code4rena.com/reports/2023-10-ethena |
| stablecoins/CDP | Code4rena | 2024-04-dyad | 2024-04-25 | 10 | 9 | 19 | https://code4rena.com/reports/2024-04-dyad |
| staking/rewards/gauges | Code4rena | 2024-03-gitcoin | 2024-03-12 | 1 | 0 | 1 | https://code4rena.com/reports/2024-03-gitcoin |
| staking/rewards/gauges | Sherlock | 2024-07-kwenta-staking-contracts | 2024-08-03 | 0 | 1 | 1 | Sherlock contest id 493 |
| staking/rewards/gauges | Sherlock | 2024-10-gamma-rewarder | 2024-10-27 | 1 | 1 | 2 | Sherlock contest id 496 |
| staking/rewards/gauges | Sherlock | 2025-03-symm-io-stacking | 2025-03-10 | 1 | 5 | 6 | Sherlock contest id 838 |
| staking/rewards/gauges | Sherlock | 2025-05-layeredge | 2025-05-25 | 2 | 1 | 3 | Sherlock contest id 952 |
| vaults/ERC4626/yield | Code4rena | 2023-07-pooltogether | 2023-07-14 | 9 | 27 | 36 | https://code4rena.com/reports/2023-07-pooltogether |
| vaults/ERC4626/yield | Code4rena | 2024-04-noya | 2024-05-17 | 23 | 63 | 86 | https://code4rena.com/reports/2024-04-noya |
| vaults/ERC4626/yield | Sherlock | 2024-05-beefy-cowcentrated-liquidity-manager | 2024-05-28 | 0 | 1 | 1 | Sherlock contest id 303 |
| vaults/ERC4626/yield | Sherlock | 2025-05-yearn-ybold | 2025-05-25 | 2 | 1 | 3 | Sherlock contest id 977 |

**Totals:** 41 contests, 731 H/M findings (232 High, 499 Medium).

### Breakdown by protocol type

| Protocol type | Contests | Findings | High | Medium |
|---|---|---|---|---|
| AMM/DEX & concentrated liquidity | 4 | 85 | 28 | 57 |
| NFT/marketplace/launchpad | 4 | 82 | 27 | 55 |
| bridges/cross-chain | 4 | 92 | 31 | 61 |
| governance/voting-escrow | 3 | 20 | 10 | 10 |
| lending/borrowing | 5 | 105 | 26 | 79 |
| liquid staking/restaking | 4 | 40 | 17 | 23 |
| perps/derivatives | 4 | 107 | 36 | 71 |
| stablecoins/CDP | 4 | 61 | 18 | 43 |
| staking/rewards/gauges | 5 | 13 | 5 | 8 |
| vaults/ERC4626/yield | 4 | 126 | 34 | 92 |

## Scoring used in promises.md / promises.json / checklist.md

- `rank_score` = sum over the pattern's findings of finder_weight x severity_weight. finder_weight: 1.0 if n_finders <= 3, 0.6 if 4-10, 0.3 if > 10, 0.5 if unknown. severity_weight: 1.5 High, 1.0 Medium.
- `crowd-miss score` (`rare_share`) = share of the pattern's findings with known n_finders that were found by 3 or fewer finders. Higher = more often missed by the crowd.

## Known gaps and caveats

- **Payout per finding: null for every row.** Neither the C4 report pages nor the Sherlock judging READMEs state a dollar payout per finding. C4 award splits depend on duplicate counts and quality scores; Sherlock pools are split across issues. We did not estimate payouts.
- **NOYA finder counts:** 50 of 86 NOYA findings have `n_finders = null` because the report hides the duplicate finders behind a link. `duplicate_submissions_upper_bound` gives 1 + satisfactory duplicates, which can overcount if one warden filed several duplicates. These rows are excluded from medians and counted with finder_weight 0.5.
- **Finder counts elsewhere** count the names in the report's "Submitted by / also found by" (C4) or "Found by" (Sherlock) line. A team counts as one finder.
- **Promise assignment is a judgement call.** Each finding was read (title + summary) and mapped by hand to one of 65 generic promise patterns. Borderline cases (e.g. design issues, "X02 external integration", "X01 logic error") are coarse buckets.
- **Coverage is uneven.** Staking/rewards/gauges has 5 contests but only 13 findings; governance/voting-escrow has 3 contests and 20 findings. NOYA alone contributes 86 findings, so vault patterns lean towards NOYA's connector/TVL issues.
- **Candidates dropped:** C4 `2024-02-uniswap-foundation` (UniStaker Infrastructure: no H/M findings, only QA/analysis), Sherlock `2025-01-aave-v3-3` (judging README empty, issues carry no severity/duplicate labels), Sherlock `2024-06-makerdao-endgame` (final report: 0 High, 0 Medium, 2 Informational). Also downloaded but not used (enough coverage already, or few findings; all ended before 2025-06-01): C4 2023-01-opensea, 2023-06-stader, 2023-07-nounsdao, 2024-12-flex-perpetuals, 2025-03-starknet-perpetual, 2025-01-liquid-ron, 2024-09-fenix-finance, 2023-11-shellprotocol, 2024-02-thruster, 2024-06-badger; Sherlock 2023-07-kyber-swap, 2024-05-gamma-staking, 2024-03-woofi-swap, 2023-12-dodo, 2024-11-tally (judging README empty).
- **Header mismatch:** the C4 Axelar report header says "Medium Risk Findings (9)" but lists M-01 to M-10; all 10 listed findings are included.
- **Tool hints** are per promise pattern (what kind of tool suits that property), not a record of which tool found the original bug.
- Sherlock repo names use the contest *start* month; eligibility used the API end date (e.g. Sherlock repo `2025-05-dodo-cross-chain-dex` ended 2025-06-09 and is held out; it was not read).

## Planned: inbox of X-scout leads
- `hunt-library/inbox/x-hacks.jsonl` will be created daily by an X scout (new hack/exploit write-ups seen on X).
- Claude folds the inbox into the library weekly (new promise patterns / detectors), keeping the train/test split rule above.
- Not in this PR yet: the inbox file does not exist on the box at PR time; this note records the planned flow only.
