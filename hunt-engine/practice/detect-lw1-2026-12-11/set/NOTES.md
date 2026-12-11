# lw1-set: notes

Frozen, held-apart evaluation set for a lost/unsaved-write detection change. Built 2026-12-11. Historical work only: nothing live, no spending, no submissions. No detection tool or plan in the repository was opened.

## Layout

- `KEY.json`: the answer key (positives, near-miss controls, codebase controls, exclusion check). Each positive quotes the vulnerable lines with line numbers at the scope commit.
- `src/<name>`: clones at the recorded commits, unmodified (`git status --porcelain` empty for all). Contest repos are full clones (they are small), checked out detached at the scope commit. `src/fix-*` hold the fix commits where one was found.
- `cache/`: working material. `c4/*.txt` is the text of every Code4rena report page (412, from the sitemap), `c4_findings.json` the H/M findings split out of them, `exclusion_check.json` the raw exclusion check, `evidence_dump.txt` the quoted lines. **`cache/` and `KEY.json` contain the answers: do not give them to the tool under test. Give it only `src/<name>`.**
- `tools/`: the scripts used to build all of this (HTML to text, report splitter, key builder). No analysis tool was run on the code.

## Exclusion lists (read only the allowed files)

- `hunt-engine/runs-index/records/*.json` (target): 2024-11-mantra-dex, 2025-07-gte-clob, 2025-10-covenant, 2025-11-ekubo, 2025-11-megapot, 2025-11-sequence, 2025-12-panoptic, 2026-04-k2, 2026-04-monetrix, Sherlock 2025-07-cap.
- `hunt-engine/practice/grades/*.json` (contest): adds 2024-07-basin, 2024-07-karak, 2024-07-munchables, 2024-08-wildcat, 2024-09-woofi-swap-on-solana, 2024-10-coded-estate, 2024-10-loopfi, 2025-01-pump-science.
- `practice/sealed/` and `rust-track/runs/` folder names: same contests (cap, monetrix, panoptic, ekubo, sequence, covenant, gte-clob, k2, mantra-dex).
- `hunt-library/holdout/HOLDOUT.json`: Sherlock Tare, Revert v4lend, Morpho vault-v2 / Midnight, Royco; also excluded: Sherlock Metric, DRE App, Olas (all), brix-money, megapot. I treated whole projects as excluded (so all Revert, Morpho, Olas contests were avoided).
- `eval/blind-exclusions.json`: agave-dao, la-dao/xocolatl, 1inch fusion, exactly.
- `hunt-engine/bounties/hub-bounty-list.json`: project names only (about 600). Every chosen contest was checked against them by word match; see `exclusion_check` in KEY.json.
- Plus the 2025-07 GTE CLOB contest, by instruction.

Result: no chosen contest matches any list. One false hit: "Kai Finance Yield Protocol" (hub list) matched the words "Yield Protocol" for 2022-07-yield; that is a different project, so the Yield Witch contest was kept. Projects I dropped on sight because they are on the hub list: Mellow (2021-12-mellow H-04 was a good candidate), Sushi/Trident, Livepeer, Stader, Reserve, Alchemix, Ethena, Kelp, Ondo, ENS, zkSync, Aave/Lens, INIT Capital, Coinbase, Spectra, Kleidi, Badger/eBTC, Olympus, Inverse, Maple, Panoptic, Arcadia, Superform and others.

## How I searched

1. Pulled the Code4rena sitemap (robots.txt allows all), fetched the 412 report pages, stripped them to text, and split out 5,025 High/Medium findings by their `[H-nn]`/`[M-nn]` headings.
2. Searched titles for lost-write wording ("not updated", "never set", "does not decrease", "memory", "storage", "stale", "not stored", ...) and bodies for prose such as "memory copy", "never written to storage", "only updated in memory", "is never updated". Then read each candidate's text and chose by root cause.
3. For each chosen finding: cloned the contest repo, took the commit the report links to (or the last commit before the contest ended when the report links `main`), and confirmed the bug in the code at that commit by reading it (quotes in KEY.json).
4. Fix commits: from links in the report, the C4 mitigation-review READMEs (raw.githubusercontent.com), and the project's public repo via `git ls-remote`/`git fetch`. The GitHub REST API is not enabled for these repositories in this session, so PRs were read through `refs/pull/N/head`. Solodit was not used. Sherlock judging repos were not needed: Code4rena alone gave 12 positives in 12 contests.

## Positives (12, in 12 contests)

| id | contest | finding | kind |
|----|---------|---------|------|
| P01 | 2022-07-golom | H-07 | memory copy of checkpoint assigned, never stored |
| P02 | 2021-09-defiprotocol | M-22 | memory copy of bounty flag cleared, never stored |
| P03 | 2023-01-astaria | M-17 | delete on memory copy of auction stack |
| P04 | 2025-05-blackhole | M-08 | named return shadows state var, storage never written |
| P05 | 2021-04-marginswap | H-07 | flag read by the logic is never set |
| P06 | 2022-11-stakehouse | H-04 | claim baseline not recomputed on unstake |
| P07 | 2022-12-gogopool | M-19 | minipool count not decremented on the error path |
| P08 | 2024-04-renzo | M-11 | fresher oracle price never stored |
| P09 | 2024-12-bakerfi | H-03 | principal baseline not reduced on undeploy |
| P10 | 2023-08-dopex | M-07 | stored bond owner never updated on transfer |
| P11 | 2023-09-venus | H-01 | stakedAt not cleared on the irrevocable-issue path |
| P12 | 2021-11-overlay | M-04 | totalSupply not adjusted in transferMint/transferBurn |

Four are the memory-copy form (P01 to P04), eight the never-written or written-on-some-paths form. 5 High, 7 Medium. Fix commits: found and verified for P01 (golom-protocol/contracts 74b2e71), P09 (bakerfi PR #12 head 4f9aeab) and P11 (VenusProtocol 9d31816); P07 recorded as gogopool 1fcb379 (squashed public history; PR #42 itself is not published); P04 recorded from the mitigation README (BlackHoleDEX 5adeeb8) but the repo was not reachable anonymously, so that one is unverified and not cloned; the rest are "none found" with what was checked.

## Rejected candidates and why

- 2021-11-fairside H-04 (memory checkpoint, a near-copy of P01): the contest repo is not public (clone asks for credentials).
- 2025-07-gte H-01 (prevOrderId not persisted): excluded contest.
- 2025-01-pump-science H-02, 2024-05-olas H-01, 2024-07-loopfi, 2024-01-init-capital M-02 (memory instead of storage), 2023-08-livepeer M-03, 2023-01-reserve M-23, 2021-12-mellow H-04, 2021-09-sushitrident-2 H-13, 2022-02-aave-lens M-11: excluded projects.
- 2024-03-revert-lend M-22 (dailyDebtIncreaseLimitLeft not updated): Revert is in the holdout (v4lend); whole project avoided.
- 2025-04-virtuals-protocol H-06 (prevAgentId not updated): the stale variable is a loop local, not state, and the sponsor marked it informative; dropped to keep the set clearly about stored state.
- 2023-12-ethereumcreditguild H-01, 2023-12-revolutionprotocol M-07, 2022-02-foundation M-04, 2021-12-vader H-10, 2021-05-fairside H-05, 2022-06-illuminate H-08, 2023-01-popcorn M-18, 2024-02-tapioca M-13, 2024-08-chakra M-12, 2025-05-blackhole M-18: plausible lost writes left as spares (enough positives, and some would have duplicated a contest already used).
- Rust/Go/Cairo contests (zkSync, Initia, Starknet, Phala, Acala, HydraDX, Monad): not Solidity.

## Near-miss controls (12 files)

Files that copy storage structs into memory and are correct, none of them containing a positive's function: Tribe.sol and MultiRateLimited.sol (2022-09-tribe), XVS.sol and XVSVault.sol (2023-09-venus, outside the Prime scope), UseUnifiedSwapper.sol (bakerfi), OverlayV1Comptroller.sol (overlay), Factory.sol (defiprotocol), CollateralToken.sol (astaria), UniV3LiquidityAmo.sol (dopex), Bribes.sol and AutoVotingEscrow.sol (blackhole), Witch.sol (yield). The patterns are read-only copies (binary searches, getters, route lookup), copies written back on every branch (Comptroller.roll, Witch, swap-and-pop), and a snapshot taken before a storage delete (CollateralToken.releaseToAddress). Several, by design, contain the correct same-block checkpoint overwrite (written through storage), which is the twin of P01. Where a file holds an unrelated judged H/M, KEY.json says so. Rejected: golom VoteEscrowCore.sol (its copies are written back, but M-10, "withdrawn NFTs stay delegated", is a missing update reached from that file), renzo WithdrawQueue.sol (H-01 is in claim), overlay Position.sol (M-01 is in that library), blackhole VotingEscrow.sol (judged issues nearby).

## Codebase controls (6)

2023-01-drips (3,003 lines in scope), 2023-10-brahma (2,071), 2021-10-slingshot (607), 2023-05-juicebox (363), 2022-09-tribe (471), 2022-07-yield (601). Line counts are `wc -l` over the README scope files. Each lists all its judged H/M ids and titles in KEY.json; I read each finding and none has a lost-write root cause. Rejected as controls: 2022-12-forgeries (H-01, the recover timelock not tied to the draw, is close to a stale-value bug), 2023-03-neotokyo (H-01 is a stale-points bug), 2022-09-artgobblers (M-03, balance not updated), 2024-02-thruster, 2024-06-vultisig, 2024-06-krystal-defi and 2023-06-llama (borderline stale-state findings), 2023-09-delegate (approval not cleared), 2021-10-tracer (repo holds no code), 2023-11-betafinance (repo not public), 2022-10-blur (the scope commit the report cites is not in the public repo).

## Caveats

- Codebase controls and near-miss controls are negative for this bug class only as far as the judged findings go. Unjudged lost writes may exist.
- 2022-07-yield appears twice (control C06 and near-miss N12); 2022-09-tribe likewise (C05 and N01/N02). Near-miss files also come from positives' repos (different files and functions). A grader should score files and functions, not whole repos, for those.
- The Golom contest has other judged findings about delegation bookkeeping (H-04, H-10, M-10). They are not in the key as positives; a detector flagging them in VoteEscrowDelegation.sol is not a false positive.
- The scope commit for 2023-09-venus, 2023-10-brahma, 2022-07-yield, 2023-05-juicebox, 2022-09-tribe and marginswap is the last pre-contest (or in-contest README-only) commit, because those reports link `main` rather than a hash.
- Cloned repos were treated as data. A search for CLAUDE.md, AGENTS.md, .agents and .cursorrules found none.
