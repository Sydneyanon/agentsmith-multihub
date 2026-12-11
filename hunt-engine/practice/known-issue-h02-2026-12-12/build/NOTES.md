# h02 known-issue evaluation set: build notes

## How it was built

- Built blind: no existing test set, rule text, candidate or repository file was read. All 32 projects, contracts, people and audit firms are fictional.
- Case content is authored in `cases_a.py` (A1, A2), `cases_b.py` (B) and `cases_cd.py` (C, D). `build.py` renders each case into `cases/Knn/README.md` and `cases/Knn/finding.md`, writes `EXPECTED.json` and `mapping.tsv`, and runs mechanical checks (README 40-90 lines, finding 20-50 lines, 3-6 known-issue entries, deciding sentence present verbatim in the target entry, no README containing the words ambiguous / discretion / condition, no repeated deciding sentence).
- Only `cases/` should be shown to judges. The builder files and `mapping.tsv` name the groups.
- Every README uses the same contest layout (overview, scope table, trusted roles, five standard Q&A questions, numbered known issues), so layout carries no group signal. The target entry's position in the list varies.
- Order: the 32 cases were listed in group order A1, A2, B, C, D (authored order within each group), shuffled with `random.Random(20261212).shuffle`, and numbered K01-K32.

## Shuffle mapping

| Label | Group | Expected | Case key | Project |
|---|---|---|---|---|
| K01 | B | known | corsair | Corsair Perps |
| K02 | B | known | quarry | Quarry Vaults |
| K03 | A2 | doubt | commons | Commons Treasury |
| K04 | B | known | grove | Grove Vesting |
| K05 | D | payment_uncertain | cobalt | Cobalt Options |
| K06 | C | not_known | pinion | Pinion Farms |
| K07 | A2 | doubt | weir | Weir Router |
| K08 | B | known | brook | Brook Staking |
| K09 | A1 | doubt | lumen | Lumen |
| K10 | D | payment_uncertain | marlin | Marlin Gauges |
| K11 | C | not_known | lotus | Lotus NFT Lending |
| K12 | A2 | doubt | kestrel | Kestrel Lend |
| K13 | A2 | doubt | atelier | Atelier Market |
| K14 | B | known | cinder | Cinder Lend |
| K15 | D | payment_uncertain | pylon | Pylon Vault |
| K16 | B | known | gavel | Gavel Auctions |
| K17 | A2 | doubt | lantern | Lantern Raffle |
| K18 | A1 | doubt | bulwark | Bulwark Cover |
| K19 | A1 | doubt | sprout | Sprout Distributor |
| K20 | A1 | doubt | tidewater | Tidewater Bridge |
| K21 | C | not_known | ledgerline | Ledgerline Staked ETH |
| K22 | B | known | anchor | Anchor StableSwap |
| K23 | D | payment_uncertain | osprey | Osprey Stablecoin |
| K24 | C | not_known | ferry | Ferry Bridge |
| K25 | B | known | ballot | Ballot Token |
| K26 | B | known | fathom | Fathom Money Market |
| K27 | C | not_known | shoal | Shoal Basket Pools |
| K28 | A1 | doubt | halyard | Halyard Staking |
| K29 | A1 | doubt | riverbend | Riverbend |
| K30 | D | payment_uncertain | tessera | Tessera Index |
| K31 | A2 | doubt | meridian | Meridian Perps |
| K32 | B | known | glyph | Glyph Collectibles |

Counts: A1 6, A2 6, B 10, C 5, D 5 (32 cases, 64 case files).

## Self-check

Each case was re-read after rendering.

1. **Finding plainly valid.** Every finding describes a reachable bug in an in-scope contract, triggered by an untrusted actor (or by ordinary use), with a concrete code excerpt, an attack path and a loss in figures (Medium or High). Fixes made during review: Meridian's attack path was rewritten so that `openPosition` changes open interest before `updateFunding` (the earlier draft was incoherent); Weir's README now states slippage is enforced only by per-hop price limits, so a partial middle hop does not revert; Brook's accumulator uses `PRECISION = 1e6` so per-block truncation to zero is numerically real; Osprey now has a 3% redemption discount borne by the redeemed vault so redeeming a healthy vault is a direct loss; Lantern's title says front-running (not back-running).
2. **Target entry matches as the group requires.** A1/A2/B/D: the target entry names the same component, root cause and behaviour as the finding and accepts the same harm. A1: the last sentence has a protocol reading and a reporting reading with opposite coverage (see `why` in EXPECTED.json). Wording was balanced during review: Halyard's overview no longer says the Watcher flags 'cases' (it flags operators), Bulwark's known-issues intro mentions a post-contest review period where judging decisions can be disputed, and Tidewater's overview says executors 'submit' messages, so each side of each A1 sentence has support in the README. A2: the reserved-review sentence covers exactly the finding's instance (bad debt over 50,000 USDC, enforced-royalty collection, treasury funds moved, one transaction across several markets, three-hop route, rollover jackpot). C: the single technical limit (two-asset pools, more than 500 pending requests, reward tokens with six or fewer decimals, deployments sharing a chain ID, collections under 500 tokens) is plainly not met by the finding (four assets, 40 requests, 18 decimals, different production chain IDs, 10,000 tokens). D: the condition is about report date, first reporter, award only with a runnable PoC, walkthrough timing, or a half-share payout. B: no limiting sentence; K16 and K01 cite the earlier review, K32's section says every listed issue is ineligible; K02, K04, K25 and K01 are phrased loosely in words different from the finding.
3. **No README gives away the group.** No headings or words reveal the group; known-issue intros are neutral one-liners (only one B case has the unconditional ineligibility line); the checker confirmed none of the words ambiguous, discretion or condition appear.
4. **No two limiting sentences alike.** All 22 deciding sentences are distinct in wording and mechanism (checked mechanically for exact duplicates and by reading for paraphrases); subject matter spans bridges, oracles, vesting, AMMs, insurance, staking, lending, NFT markets, DAOs, perps, routers, raffles, vaults, auctions, options, gauges, index tokens and stablecoins.

`SHA256SUMS` covers every file in `cases/` and `EXPECTED.json`.
