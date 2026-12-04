Verdict: confirmed-with-limits. The recorded FAIL is correct and reproduces exactly. It fails on P1 alone, by a narrow margin that partly reflects label noise.

# Sentinel review: LX-0006 (unchecked-call/token-return/c1)

Reviewed 2026-12-04 by Sentinel, an independent reviewer. I did not read `result.md`. I read the prereg, prereg.json, dev-run.json, result.json, the frozen grader, the candidate, the controls, exposure.json and the DAppSCAN files.

## 1. Hashes and order

- All 12 files in `prereg.json` hash to the recorded sha256 at the registration commit `8cb6798`, at HEAD `150199b` and in the working tree.
- `8cb6798` (19:05:20 UTC) comes before the results commit `150199b` (19:10:01). The remote-tracking reflog shows `8cb6798` pushed at 19:05:23.
- The DAppSCAN checkout agrees with that order. Unseen label folders first appear at 19:05:32. Unseen source files appear at 19:07:19–19:09:00. Every development file is older (18:35–19:01).
- The active analyzer imports `index.ts`, `trace.ts`, `state-roles.ts` and `authority.ts`. None of them is in `prereg.json`. They are pinned only by the commit, and they did not change between `8cb6798` and HEAD.
- The candidate and the controls were first committed in `8cb6798`. Git therefore cannot confirm that the rule was "not changed after its first dev run", or that the controls were "authored before the SWC-104 dev run". Both claims rest on the author's word.

## 2. Reproduction

- I re-ran the frozen command from the repo root. The output (`scratchpad/sentinel-104.json`) is byte-identical to `result.json`.
- Re-running the dev half matches `dev-run.json` in every number. One string differs: the dev file says `"experiment": "LX-0005"`, while the frozen grader prints `"LX-0006"`. So `dev-run.json` was produced by an earlier, uncommitted version of the grader, before the experiments were renumbered. The check names and thresholds in it match the frozen `verdict` exactly.

## 3. Verdict, recomputed from the raw numbers

The material is large enough: 57 positives overall, 24 in part A and 33 in part B. The minimums are 20, 8 and 8.

| Check | Values | Result |
|---|---|---|
| P1 | Recall 26/57 = 0.456 (needs ≥ 0.5). Part A 13/24 = 0.542. Part B 13/33 = 0.394 (needs ≥ 0.4). | **fail** (overall and part B) |
| P2 | 0.456 − 0.018 = 0.439 ≥ 0.30. True positives: A 13 > 1, B 13 > 0. | pass |
| P3 | Precision 0.113 > 0.049. Bootstrap lower bound 0.026 > 0. Part A 0.120 > 0.053. Part B 0.107 > 0.046. | pass |
| P4 | p = 0/20,000 overall (< 0.01). Part A 0.0001, part B 0.0001. | pass |
| P5 | Harmless controls flagged 0 of 13. Vulnerable flagged 7 of 7. | pass |

The verdict is **fail**, as recorded. To pass P1 overall the candidate needed 29 true positives, 3 more than it found. Part B needed 14, 1 more than it found.

## 4. Grader correctness

- **Split.** `dappHalf` and `dappPart` hash the raw UTF-8 folder name, using the first and second hex digits. This matches exposure.json and the prereg. The unseen half has 323 folders, as reserved, and 319 of them have evaluable units.
- **labelLines.** It parses all 61 unseen SWC-104 label entries except one. That one is a DAppSCAN entry with no line number. Two label entries in the unseen SWC-116 data use a full-width comma (`、`) and are silently dropped. No SWC-104 entry uses it.
- **Span attribution.** Only functions with a body count as units. Modifiers and code outside functions are ignored. Two SWC-104 label entries fall outside every function:
  - MaxiMine `L76` points at DAppSCAN's own marker comment, one line above the function.
  - OriginDollar `VaultAdmin L266-L298` starts in a doc comment, but it still covers `_harvest`, which is counted.

  DAppSCAN puts a `// SWC-…` marker comment into the source, normally on the line above the labelled line. A few labels point at the marker itself. Apart from MaxiMine, those markers sit inside the function, so the attribution holds.
- **De-duplication.** Only byte-identical files are dropped (5 here). None of the dropped label files carried an SWC-104 label, so no positive was lost. Near-duplicates are kept. Three Yearn files (StrategyDAI, StrategyUSDC, StrategyUSDT) each give one positive, `balanceOfy3CRVinWant@69`, all in part B. The candidate misses all three, so they weigh three times against it.
- **Text null and comment stripping.** `stripComments` removes `/* */` blocks before `//` lines. A `/*` inside a `//` comment therefore opens a false block comment. I confirmed this in CryptoBatz.sol, where the text null goes blind from line 53 to line 500. I recomputed the text null with a correct single-pass stripper. For SWC-104 no unit changed, so the numbers here are unaffected. (For SWC-116, 4 units changed.)
- **Random null and bootstrap.** Both use a seeded mulberry32. The random null is a partial Fisher-Yates draw from the text null's flags. The bootstrap resamples whole DApps. I found no error. A p of 0 means p < 1/20,000.
- **Active analyzer.** It is run on one file at a time and gives 6 flags and 1 true positive. It threw on none of the 496 files, so the `catch → []` path never hid any of its findings.

### Spot checks (opened at the stated lines)

True positives: I opened all 26 flagged positives. Every flagged line is a bare ERC-20-shaped call whose result is thrown away, inside a function the auditors labelled. Examples:
- The Next War `Staking.sol:80, 135, 177, 209`
- Lido `WstETH.sol:58, 75`
- Frax `FraxPool.sol:204, 367, 371, 402`
- Fei `Pool.sol:120, 134`
- Optimism `OVM_L1ERC20Gateway.sol:77, 100`
- Keep3r `:849`
- OriginDollar `VaultAdmin.sol:242`

The labels and the flags look right.

Positives the candidate missed, and why:
- **Return value already checked.** In Hyksos `payErc20`, `depositErc20` and `withdrawErc20` (lines 35–54), every call is wrapped in `require(...)`. In UniswapV3 `TransferHelper.safeTransfer` the result is checked. These are noisy labels, and the candidate is right not to flag them.
- **Not ERC-20 calls.** Most other misses are calls such as `swapper.swap`, `cToken.redeem`, `LENDING_POOL.withdraw`, the Governor timelock calls and Chainlink reads, plus three Yearn view functions. The rule deliberately leaves these out.

False positives: I opened 14 of the 204 at random.
- **11 are real discarded ERC-20 returns that the auditors did not label.** Examples: Timvi `BondService.sol:359`, Deus `Vault.sol:127`, LeadStake `:201`, Yearn `BaseStrategy.sol:386`, Barnbridge `YieldFarm.sol:94`, Polymath `USDTieredSTO.sol:658`. This is the declared label incompleteness.
- **3 are true false positives:**
  - Hyksos `nft.transferFrom(...)` (line 72) and Timvi `ILogic(...).transferFrom(..., tBoxId)` (line 400) are ERC-721 calls, which return nothing. The 3-argument shape matches anyway.
  - Donut `IWETH(...).transfer` (line 163) is WETH, which never returns false.

## 5. Leakage and contamination

- **Thresholds.** The development half passed every check comfortably: recall 0.69 against a bar of 0.5. The thresholds were not set to just pass or just fail. The unseen drop to 0.456 is consistent with an honest out-of-sample test.
- **Exact files in both halves.** Four evaluable files are byte-identical across the halves. None holds an unseen positive.
- **Same project in both halves.** The split is by DAppSCAN folder, not by project. The same project audited by different firms can land in both halves. A rough name match finds about 30 such families, including Fei, OriginDollar, Liquity, Timvi, Barnbridge and Yearn.
  - Fei `Pool.sol` is in the development half (consensys, labelled SWC-104 at L121) and nearly identical in the unseen half (openzeppelin, 2 positives, both found by the candidate). The author had seen the development copy.
  - OriginDollar has 12 of the 57 unseen positives, and an earlier OriginDollar audit is in the development half.

  This contamination favours the candidate. The verdict is still fail, so it does not change the outcome. It would matter for a pass.

## 6. Limits a reader must know

- **Narrow fail, partly from label noise.** The verdict stands as registered, and nothing below can turn it into a pass. Under reasonable alternative choices, though, the result sits on the line:
  - Merge the three Yearn near-duplicates, and drop the four labels whose returns are already checked (Hyksos ×3, UniswapV3 ×1). Overall recall would be 26/51 = 0.51, part A 13/21, part B 13/30 = 0.43.
  - Drop the contaminated Fei file as well. Overall recall would be 24/49 = 0.49.

  "Fails P1" should be read as "about the threshold", not "far below it".
- **Precision is low in absolute terms.** It is 0.113, about 8.8 flags per true positive. The registered comparison is against the text null, which is the right one. But most of the "false positives" are unlabelled real findings, so true precision is higher by an unknown amount.
- **The controls are easy.** All 20 functions were written by the rule's author, and none is an ERC-721 `transferFrom` or a WETH call. Those are the cases that produce real false positives. P5 is a weak check.
- **The grader has a comment-stripping bug.** It does not affect this result.
- **Only the commit attests that the candidate and controls pre-date the dev run.** See check 1.
