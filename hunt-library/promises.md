# Promises library v1

Reusable "promises" (rules a protocol implicitly guarantees) mined from paid High/Medium findings in 41 Code4rena and Sherlock contests that ended before 2025-06-01. Each promise is tied to a generic invariant a fuzzer/symbolic tool can check.

**Ranking.** Within each protocol type, patterns are ranked by `rank_score` = sum over findings of finder_weight x severity_weight, where finder_weight is 1.0 for n_finders <= 3, 0.6 for 4-10, 0.3 for > 10 (0.5 if unknown), and severity_weight is 1.5 for High, 1.0 for Medium. **Crowd-miss score** = `rare_share`, the share of the pattern's findings (with known finder counts) found by 3 or fewer finders.

Pattern codes (A = accounting, R = rewards, S = staking/emissions, L = lending/liquidation, O = oracle, D = decimals, F = fees, G = general safety, T = timing/MEV, V = voting, B = bridge, P = precision, X = implementation/integration) are defined in `promises.json -> patterns_catalog`.


## AMM/DEX & concentrated liquidity  (85 findings, 37 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | R06 | Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends. | 7 (4/3) | 5 | 0.14 | 4.9 | fuzz |
| 2 | X03 | Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions). | 4 (2/2) | 5 | 0.50 | 3.8 | symbolic |
| 3 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 7 (2/5) | 14 | 0.14 | 3.75 | fuzz |
| 4 | S02 | Periodic emissions and reward budgets are computed and distributed exactly as specified, including every component. | 4 (1/3) | 3.5 | 0.50 | 3.5 | symbolic |
| 5 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 3 (1/2) | 2 | 1.00 | 3.5 | fuzz |
| 6 | R04 | Rewards are proportional to stake and time staked: new entrants don't get past rewards, and users get their full earned share. | 5 (2/3) | 12 | 0.20 | 2.95 | fuzz |
| 7 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 3 (1/2) | 3 | 0.67 | 2.8 | manual-review |
| 8 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 4 (2/2) | 8.5 | 0.25 | 2.65 | fuzz |
| 9 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 3 (0/3) | 2 | 0.67 | 2.6 | symbolic |
| 10 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 4 (0/4) | 4.5 | 0.25 | 2.5 | fuzz |
| 11 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 3 (1/2) | 5 | 0.33 | 2.4 | fuzz |
| 12 | X02 | Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs. | 2 (0/2) | 1.5 | 1.00 | 2.0 | fork-test |
| 13 | O03 | Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance). | 2 (1/1) | 5.5 | 0.50 | 1.9 | fork-test |
| 14 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 3 (1/2) | 13 | 0.33 | 1.75 | fuzz |
| 15 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 2 (0/2) | 3 | 0.50 | 1.6 | fuzz |
| 16 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 2 (0/2) | 4.5 | 0.50 | 1.6 | fuzz |
| 17 | V02 | Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state. | 3 (2/1) | 16 | 0.00 | 1.5 | fuzz |
| 18 | F05 | Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended. | 1 (1/0) | 1 | 1.00 | 1.5 | manual-review |
| 19 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 1 (1/0) | 1 | 1.00 | 1.5 | fork-test |
| 20 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 2 (2/0) | 16 | 0.00 | 1.35 | fuzz |
| 21 | S03 | Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 22 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 2 (0/2) | 26 | 0.00 | 0.9 | fuzz |
| 23 | L02 | Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation. | 2 (1/1) | 31 | 0.00 | 0.75 | fuzz |
| 24 | V01 | Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated. | 2 (0/2) | 15.5 | 0.00 | 0.6 | fuzz |
| 25 | R07 | Rewards are paid to the position owner, even when an approved operator performs the action. | 1 (0/1) | 5 | 0.00 | 0.6 | fuzz |
| 26 | R02 | A position or stake is credited for rewards only once, and reward checkpoints are correct when reward tokens are removed and re-added. | 1 (0/1) | 10 | 0.00 | 0.6 | fuzz |
| 27 | L05 | Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators. | 1 (0/1) | 5 | 0.00 | 0.6 | fuzz |
| 28 | L08 | Minimum collateral/debt limits prevent dust positions that are uneconomical to liquidate, and cannot be bypassed. | 1 (0/1) | 4 | 0.00 | 0.6 | fuzz |
| 29 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 1 (0/1) | 4 | 0.00 | 0.6 | manual-review |
| 30 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 1 (1/0) | 15 | 0.00 | 0.45 | fuzz |
| 31 | V03 | Governance processes (voting, proposals, gauge setup) can proceed and finalise as designed. | 1 (1/0) | 45 | 0.00 | 0.45 | manual-review |
| 32 | R03 | One user's action cannot reset or reduce another user's accrued rewards. | 1 (1/0) | 17 | 0.00 | 0.45 | fuzz |
| 33 | S01 | Staking tiers and lock multipliers reflect the user's current stake and lock duration. | 1 (0/1) | 14 | 0.00 | 0.3 | fuzz |
| 34 | A05 | The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1. | 1 (0/1) | 35 | 0.00 | 0.3 | fuzz |
| 35 | L01 | A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once. | 1 (0/1) | 11 | 0.00 | 0.3 | fuzz |
| 36 | O04 | The price used is for the correct asset, route and decimals. | 1 (0/1) | 12 | 0.00 | 0.3 | manual-review |
| 37 | G10 | Return values of token transfers/approvals and low-level calls are checked. | 1 (0/1) | 20 | 0.00 | 0.3 | manual-review |

### 1. [R06] No stranded entitlements
- **Promise:** Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends.
- **Invariant template:** `uint256 e = earned(user); trigger(killGauge | merge | emergencyWithdraw | underfund); assert(claimable(user) >= e);`
- **How it typically breaks:** Killing a gauge zeroes unclaimed rewards, merging lock NFTs drops rewards, or claims are capped by an underfunded balance.
- **Findings:** 7 (High 4, Medium 3); median n_finders 5; crowd-miss 0.143
- **Tool hint:** fuzz
- **Root-cause variants seen:** arbitrage rewards lost; emergency unlock hijacks rewards; emergency-withdraw rewards not redistributed; kill gauge zeroes unclaimed rewards; merge loses rewards; unclaimed after last period lost; unutilised rewards stranded
- **Examples (fewest finders first):**
  - 2024-01-salty M-24 (Medium, n_finders=1): Salt Rewards - Rewards related to Arbitrage profits for pools can be lost ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-06-velocimeter H-06 (High, n_finders=4): If user merges their `veNFT`, they'll lose part of their rewards ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-06-magicsea M-08 (Medium, n_finders=4): Unclaimed rewards when emergency withdrawing are not redistributed in `MasterChef` and `MlumStaking` ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 2. [X03] Arithmetic safety
- **Promise:** Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions).
- **Invariant template:** `use extreme values; assert(no revert from overflow && result correct);`
- **How it typically breaks:** Silent overflow in reserves, underflow locking deposits, unsafe uint128 casts, compiler bugs.
- **Findings:** 4 (High 2, Medium 2); median n_finders 5.0; crowd-miss 0.5
- **Tool hint:** symbolic
- **Root-cause variants seen:** old compiler underflow; overflow in price calc; overflow revert; underflow in zap
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-05 (Medium, n_finders=1): addDust does not achieve the goal correctly and may overflow revert ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-01-salty M-25 (Medium, n_finders=3): Incorrect assumption in PoolMath.sol can cause underflow when zapping is used ([source](https://code4rena.com/reports/2024-01-salty))
  - 2023-08-goodentry H-03 (High, n_finders=7): Overflow can still happen when calculating priceX8 inside poolMatchesOracle operation ([source](https://code4rena.com/reports/2023-08-goodentry))

### 3. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 7 (High 2, Medium 5); median n_finders 14; crowd-miss 0.143
- **Tool hint:** fuzz
- **Root-cause variants seen:** ballot name squatting; bribe rewarder creation DoS; hardcoded delegate limit gas DoS; no proposal time limit; overflow blocks votes; poisonous proposals block updates; proposal slots exhausted
- **Examples (fewest finders first):**
  - 2024-06-magicsea H-07 (High, n_finders=1): Attacker can block all votes to a specific pool by triggering an overflow error ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))
  - 2024-01-salty M-03 (Medium, n_finders=10): Creation of token whitelisting proposals can be DOS’d ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-19 (Medium, n_finders=12): No proposal time limit traps sponsors of unpopular proposals ([source](https://code4rena.com/reports/2024-01-salty))

### 4. [S02] Emission accounting
- **Promise:** Periodic emissions and reward budgets are computed and distributed exactly as specified, including every component.
- **Invariant template:** `assert(distributed(period) + remainder(period) == emission(period));`
- **How it typically breaks:** Wrong call order, wrong period calculation, or an omitted reward component.
- **Findings:** 4 (High 1, Medium 3); median n_finders 3.5; crowd-miss 0.5
- **Tool hint:** symbolic
- **Root-cause variants seen:** POL rewards misrouted; promised reward share wrong; weekly emissions miscalc; wrong call order in distribution
- **Examples (fewest finders first):**
  - 2024-01-salty M-20 (Medium, n_finders=2): Some rewards from POL will not be send to team wallet nor burned ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-23 (Medium, n_finders=3): StakingRewards pools are not given their promised share of rewards due to incorrect calculation ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-06-magicsea H-03 (High, n_finders=4): Wrong call order for `setTopPoolIdsWithWeights`, resulting in wrong distribution of rewards ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 5. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** index out of bounds; poke DoS uses stale voting power; supply calc reverts
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-03 (Medium, n_finders=1): Incorrect boundaries check in GeVault’s getActiveTickIndex can temporarily freeze assets due to Index out of bounds error ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-06-velocimeter H-03 (High, n_finders=2): poke() may be dos ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-06-velocimeter M-09 (Medium, n_finders=3): The circulating_supply() of the Minter contract may revert, resulting in the inability of the Minter to periodically emit Flow tokens ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 6. [R04] Proportional accrual
- **Promise:** Rewards are proportional to stake and time staked: new entrants don't get past rewards, and users get their full earned share.
- **Invariant template:** `deposit(alice, t0); skip(dt); deposit(bob, t1); assert(earned(bob) == 0 || earned(bob) <= rewardsSince(t1));`
- **How it typically breaks:** Reward-per-token not checkpointed on entry, first LP takes initial rewards, or reward share mis-split.
- **Findings:** 5 (High 2, Medium 3); median n_finders 12; crowd-miss 0.2
- **Tool hint:** fuzz
- **Root-cause variants seen:** first LP claims all initial rewards; first depositor breaks rewards accounting; new stakers get full past rewards; rewards before first depositor lost; stale arbitrage profits on re-whitelist
- **Examples (fewest finders first):**
  - 2024-06-velocimeter M-06 (Medium, n_finders=1): Rewards supplied to a gauge, prior to its first depositor will be permanently lost. ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-01-salty H-04 (High, n_finders=9): First depositor can break staking-rewards accounting ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-10 (Medium, n_finders=12): Unwhitelisting does not clear _arbitrageProfits, so re-whitelisting may result in an unfair distribution of liquidity rewards ([source](https://code4rena.com/reports/2024-01-salty))

### 7. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 3 (High 1, Medium 2); median n_finders 3; crowd-miss 0.667
- **Tool hint:** manual-review
- **Root-cause variants seen:** admin validation invalid; inconsistent approval check; no access control on release
- **Examples (fewest finders first):**
  - 2024-01-salty H-01 (High, n_finders=1): Development Team might receive less SALT because there is no access control on VestingWallet#release() ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-06-velocimeter M-08 (Medium, n_finders=3): `Voter.replaceFactory()` and `Voter.addFactory()` functions are broken. ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-06-magicsea M-06 (Medium, n_finders=15): Inconsistent check in `harvestPositionsTo()` function ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 8. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 4 (High 2, Medium 2); median n_finders 8.5; crowd-miss 0.25
- **Tool hint:** fuzz
- **Root-cause variants seen:** max lock cannot be disabled; sent to msg.sender not recipient; unused input not refunded; wallet change stuck after rejection
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-01 (Medium, n_finders=2): V3 Proxy does not send funds to the recipient, instead it sends to the msg.sender ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2023-08-goodentry H-05 (High, n_finders=6): V3Proxy swapTokensForExactETH does not send back to the caller the unused input tokens ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-06-velocimeter H-08 (High, n_finders=11): voters cannot disable max lock ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 9. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 3 (High 0, Medium 3); median n_finders 2; crowd-miss 0.667
- **Tool hint:** symbolic
- **Root-cause variants seen:** fee calc wrong on deposit; fee rounds to zero; negative tick rounding
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-07 (Medium, n_finders=1): Incorrect calculations in deposit() function in TokenisableRange.sol can make the users suffer from immediate loss ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-01-salty M-18 (Medium, n_finders=2): _getUniswapTwapWei() will show incorrect price for negative ticks cause it doesn’t round up for negative ticks ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-06-velocimeter M-02 (Medium, n_finders=5): swap may be reverted if the input amount is not large enough, especially for low decimal tokens ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 10. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 4 (High 0, Medium 4); median n_finders 4.5; crowd-miss 0.25
- **Tool hint:** fuzz
- **Root-cause variants seen:** external call revert blocks ballot; fee-on-transfer/rebasing unsupported; unhandled tokens stuck; vote for killed gauge blocks poke
- **Examples (fewest finders first):**
  - 2024-06-velocimeter M-05 (Medium, n_finders=2): User can make their `veNFT` unpokeable by voting for a to-be-killed gauge ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-01-salty M-02 (Medium, n_finders=4): Persistent Contract Call revert prevents finalizing a ballot ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-21 (Medium, n_finders=5): When forming POL the DAO will end up stucked with DAI and USDS tokens that cannot handle ([source](https://code4rena.com/reports/2024-01-salty))

### 11. [A02] Share-price / inflation
- **Promise:** No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for.
- **Invariant template:** `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`
- **How it typically breaks:** Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds.
- **Findings:** 3 (High 1, Medium 2); median n_finders 5; crowd-miss 0.333
- **Tool hint:** fuzz
- **Root-cause variants seen:** deposit at in-range price mispriced; first depositor breaks share minting; stable curve rounding DoS
- **Examples (fewest finders first):**
  - 2023-08-goodentry H-01 (High, n_finders=1): When price is within position’s range, deposit at TokenisableRange can cause loss of funds ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2023-08-goodentry M-04 (Medium, n_finders=5): First depositor can break minting of liquidity shares in GeVault ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-06-velocimeter M-01 (Medium, n_finders=35): First liquidity provider of a newly created stable pair can cause DOS and loss of funds ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 12. [X02] External integration
- **Promise:** Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs.
- **Invariant template:** `integrate(); assert(success && result matches spec);`
- **How it typically breaks:** Obsolete staking assumptions, wrong router methods, chain-specific differences, assumed 1:1 pegs.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** suboptimal arbitrage; wrong parameters to UniV3
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-02 (Medium, n_finders=1): Incorrect parameters passed to UniV3 may cause funds stuck in the vault ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-01-salty M-16 (Medium, n_finders=2): Suboptimal arbitrage implementation ([source](https://code4rena.com/reports/2024-01-salty))

### 13. [O03] Oracle manipulation resistance
- **Promise:** Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance).
- **Invariant template:** `uint256 p0 = price(); manipulateSpot(); assert(price() within tolerance of p0);`
- **How it typically breaks:** Spot price or slot0 used, oracle observations rewound, or LP-derived prices manipulated.
- **Findings:** 2 (High 1, Medium 1); median n_finders 5.5; crowd-miss 0.5
- **Tool hint:** fork-test
- **Root-cause variants seen:** TWAP window wrong; spot price used
- **Examples (fewest finders first):**
  - 2024-06-velocimeter M-07 (Medium, n_finders=1): Incorrect calculation of TWAP in OptionTokenV4.getTimeWeightedAveragePrice() function. ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-01-salty H-03 (High, n_finders=10): The use of spot price by CoreSaltyFeed can lead to price manipulation and undesired liquidations ([source](https://code4rena.com/reports/2024-01-salty))

### 14. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 3 (High 1, Medium 2); median n_finders 13; crowd-miss 0.333
- **Tool hint:** fuzz
- **Root-cause variants seen:** exercise lacks slippage; min shares ineffective for first deposit; no slippage on POL
- **Examples (fewest finders first):**
  - 2024-01-salty M-28 (Medium, n_finders=3): MinShares Slippage Parameters Are Ineffective For Initial Deposit ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-26 (Medium, n_finders=13): formPOL lacks slippage and deadline protection ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-06-velocimeter H-05 (High, n_finders=22): `OptionTokenV4.exerciseLP`'s `addLiquidity` lack of slippage can be abused to make victims exercise for a lower liquidity than intended ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 15. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 2 (High 0, Medium 2); median n_finders 3.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** heartbeat mismatch; price feed disabled in volatility
- **Examples (fewest finders first):**
  - 2024-01-salty M-08 (Medium, n_finders=2): PriceFeed is likely to be disabled in times of volatility, causing liquidations and borrows to freeze ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-15 (Medium, n_finders=4): Attacker can take advantage of Chainlink price not occuring within it’s 60 minute heartbeat to make PriceAggregator calls fail ([source](https://code4rena.com/reports/2024-01-salty))

### 16. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 2 (High 0, Medium 2); median n_finders 4.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** deadline not respected; timelock bypass
- **Examples (fewest finders first):**
  - 2024-01-salty M-14 (Medium, n_finders=1): Ballots not yet past their deadline are incorrectly looped too by tokenWhitelistingBallotWithTheMostVotes() ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-31 (Medium, n_finders=8): changeWallets() can be confirmed immediately after proposalWallets() by manipulating activeTimelock beforehand ([source](https://code4rena.com/reports/2024-01-salty))

### 17. [V02] Voting-power accounting
- **Promise:** Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state.
- **Invariant template:** `assert(votingPower(user, t) == expectedDecay(lock(user), t));`
- **How it typically breaks:** Stale checkpoints, voting ignoring lock end, delegated votes locked after expiry, removed gauges losing power.
- **Findings:** 3 (High 2, Medium 1); median n_finders 16; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** stale voting power in emissions; supply checkpoint time check; vote ignores lock end
- **Examples (fewest finders first):**
  - 2024-06-velocimeter M-04 (Medium, n_finders=7): Voting power does not decay when calculating shares of flow emissions if the user does not vote again. ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-06-velocimeter H-09 (High, n_finders=16): `ve_supply` is updated incorrectly ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))
  - 2024-06-magicsea H-05 (High, n_finders=39): Voting does not take into account end of staking lock period ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 18. [F05] Economic design
- **Promise:** Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended.
- **Invariant template:** `uint256 v0 = attackerValue(); sequence(); assert(attackerValue() <= v0 + tol);`
- **How it typically breaks:** Bond discounts drain reserves, large exercises get excess discounts, or setup allows instant arbitrage.
- **Findings:** 1 (High 1, Medium 0); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** large exercise gets excess discount
- **Examples (fewest finders first):**
  - 2024-06-velocimeter H-07 (High, n_finders=1): Exercising a large amount of options gives significantly higher discounts than supposed to. ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 19. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 1 (High 1, Medium 0); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** flash loan on non-reinvested fees
- **Examples (fewest finders first):**
  - 2023-08-goodentry H-04 (High, n_finders=1): TokenisableRange’s incorrect accounting of non-reinvested fees in “deposit” exposes the fees to a flash-loan attack ([source](https://code4rena.com/reports/2023-08-goodentry))

### 20. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 2 (High 2, Medium 0); median n_finders 16.0; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** repayment sent to wrong address; unused funds not counted
- **Examples (fewest finders first):**
  - 2023-08-goodentry H-02 (High, n_finders=5): Unused funds are not returned and not counted in GeVault ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-01-salty H-06 (High, n_finders=27): When borrowers repay USDS, it is sent to the wrong address, allowing anyone to burn Protocol Owned Liquidity and build bad debt for USDS ([source](https://code4rena.com/reports/2024-01-salty))

### 21. [S03] Keeper / incentive alignment
- **Promise:** Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests.
- **Invariant template:** `performUpkeep(); assert(allRequiredStepsExecuted); assert(keeperReward <= gasSpent * maxRate);`
- **How it typically breaks:** Keepers skip steps, fail requests to collect fees, or are under-compensated.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** keeper skips step
- **Examples (fewest finders first):**
  - 2024-01-salty M-17 (Medium, n_finders=1): Caller of Upkeep may skip step 11 to save gas ([source](https://code4rena.com/reports/2024-01-salty))

### 22. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 2 (High 0, Medium 2); median n_finders 26.0; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** modify others' lock duration; steal refunded tokens
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-06 (Medium, n_finders=9): User can steal refunded underlying tokens from initRange operation inside RangeManager ([source](https://code4rena.com/reports/2023-08-goodentry))
  - 2024-06-magicsea M-07 (Medium, n_finders=43): Attacker can manipulate the `lockDuration` of other users positions ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 23. [L02] Liquidation liveness
- **Promise:** Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation.
- **Invariant template:** `makeUnhealthy(user); assert(canLiquidate(user));`
- **How it typically breaks:** Dust repayments or 1-wei liquidations front-run the liquidator, blacklisted recipients, sole-borrower edge cases, or minimum deposits delay liquidation.
- **Findings:** 2 (High 1, Medium 1); median n_finders 31.0; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** minimum deposit delays liquidation; sole borrower never liquidated
- **Examples (fewest finders first):**
  - 2024-01-salty M-04 (Medium, n_finders=12): If there is only one USDS borrower, he can never be liquidated ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty H-05 (High, n_finders=50): User can evade liquidation by depositing the minimum of tokens and gain time to not be liquidated ([source](https://code4rena.com/reports/2024-01-salty))

### 24. [V01] Vote integrity
- **Promise:** Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated.
- **Invariant template:** `vote(user); try vote(user) { } catch {}; assert(tally == sum of unique voting power);`
- **How it typically breaks:** Repeated voting, reuse of voting tokens, wrong approvals counted, or supply burns lowering thresholds.
- **Findings:** 2 (High 0, Medium 2); median n_finders 15.5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** reuse voting tokens; unstake gains voting power
- **Examples (fewest finders first):**
  - 2024-01-salty M-06 (Medium, n_finders=15): Reusing a SALT that has already been used for voting can allow a malicious proposal to pass and compromise the protocol ([source](https://code4rena.com/reports/2024-01-salty))
  - 2024-01-salty M-11 (Medium, n_finders=16): SALT staker can get extra voting power by simply unstaking their xSALT ([source](https://code4rena.com/reports/2024-01-salty))

### 25. [R07] Reward recipient
- **Promise:** Rewards are paid to the position owner, even when an approved operator performs the action.
- **Invariant template:** `harvestBy(operator, user); assert(rewardBalance(user) increased && rewardBalance(operator) unchanged);`
- **How it typically breaks:** Operator/approved-actor paths send rewards to msg.sender instead of the owner.
- **Findings:** 1 (High 0, Medium 1); median n_finders 5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** approved actor receives user's rewards
- **Examples (fewest finders first):**
  - 2024-06-magicsea M-04 (Medium, n_finders=5): Rewards might get stuck when approved actor renews a position ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 26. [R02] No double counting
- **Promise:** A position or stake is credited for rewards only once, and reward checkpoints are correct when reward tokens are removed and re-added.
- **Invariant template:** `uint256 r1 = earned(user); memorialise(user); assert(earned(user) == r1);`
- **How it typically breaks:** Repeated memorialise calls or re-added reward tokens reuse stale checkpoints and inflate rewards.
- **Findings:** 1 (High 0, Medium 1); median n_finders 10; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** withdraw claims extra rewards
- **Examples (fewest finders first):**
  - 2024-01-salty M-01 (Medium, n_finders=10): The user who withdraws liquidity from a particular pool is able to claim more rewards than they should by carefully selecting a decreaseShareAmount value such that the virtualRewardsToRemove is rounded down to zero ([source](https://code4rena.com/reports/2024-01-salty))

### 27. [L05] Bad-debt handling
- **Promise:** Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators.
- **Invariant template:** `assert(protocolBadDebt == 0 || socialisedProportionally); `
- **How it typically breaks:** Challenge rewards drain reserves, queue order skews losses, residual bad debt unhandled, or unliquidatable positions.
- **Findings:** 1 (High 0, Medium 1); median n_finders 5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** no collateral sale mechanism
- **Examples (fewest finders first):**
  - 2024-01-salty M-05 (Medium, n_finders=5): Absence of autonomous mechanism for selling collateral assets in the external market in exchange for USDS will cause undercollateralization during market crashes and will cause USDS to depeg ([source](https://code4rena.com/reports/2024-01-salty))

### 28. [L08] Dust positions
- **Promise:** Minimum collateral/debt limits prevent dust positions that are uneconomical to liquidate, and cannot be bypassed.
- **Invariant template:** `openPosition(dust); assert(reverted || liquidationProfitable(dust));`
- **How it typically breaks:** Minimum checks bypassed or set too low.
- **Findings:** 1 (High 0, Medium 1); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** minimum collateral bypass
- **Examples (fewest finders first):**
  - 2024-01-salty M-22 (Medium, n_finders=4): Minimium Collateral Check Can Be Bypassed ([source](https://code4rena.com/reports/2024-01-salty))

### 29. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 1 (High 0, Medium 1); median n_finders 4; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** ratio check wrong
- **Examples (fewest finders first):**
  - 2024-01-salty M-29 (Medium, n_finders=4): Incorrect calculation to check remaining ratio after reward in StableConfig.sol ([source](https://code4rena.com/reports/2024-01-salty))

### 30. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 1 (High 1, Medium 0); median n_finders 15; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** deposit-with-lock extends others' locks
- **Examples (fewest finders first):**
  - 2024-06-velocimeter H-01 (High, n_finders=15): `DepositWithLock` done via `OptionToken` can be abused to permanently lock a user position ([source](https://github.com/sherlock-audit/2024-06-velocimeter-judging/blob/main/README.md))

### 31. [V03] Governance liveness
- **Promise:** Governance processes (voting, proposals, gauge setup) can proceed and finalise as designed.
- **Invariant template:** `assert(canVote && canFinalize);`
- **How it typically breaks:** Votes blocked by bribe rewarders, uninitialized gauges, or voting periods too short.
- **Findings:** 1 (High 1, Medium 0); median n_finders 45; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** bribe rewarder blocks vote
- **Examples (fewest finders first):**
  - 2024-06-magicsea H-01 (High, n_finders=45): Non-functional vote() if there is one bribe rewarder for this pool ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 32. [R03] Checkpoint integrity
- **Promise:** One user's action cannot reset or reduce another user's accrued rewards.
- **Invariant template:** `uint256 a = earned(alice); vote(bob); assert(earned(alice) >= a);`
- **How it typically breaks:** A later vote or update overwrites shared reward-per-vote state without checkpointing earlier voters.
- **Findings:** 1 (High 1, Medium 0); median n_finders 17; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** later vote resets earlier voter's rewards
- **Examples (fewest finders first):**
  - 2024-06-magicsea H-02 (High, n_finders=17): A voter lose bribe rewards if another voter voted before claim. ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 33. [S01] Tier / multiplier correctness
- **Promise:** Staking tiers and lock multipliers reflect the user's current stake and lock duration.
- **Invariant template:** `extendLock(user, longer); assert(multiplier(user) == multiplierFor(longer));`
- **How it typically breaks:** Tier tracking wrong when a staker exits; multiplier uses the initial rather than new lock duration.
- **Findings:** 1 (High 0, Medium 1); median n_finders 14; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** multiplier uses old lock duration
- **Examples (fewest finders first):**
  - 2024-06-magicsea M-02 (Medium, n_finders=14): `MlumStaking::addToPosition` should assing the amount multiplier based on the new lock duration instead of initial lock duration. ([source](https://github.com/sherlock-audit/2024-06-magicsea-judging/blob/main/README.md))

### 34. [A05] Exchange-rate / backing monotonicity
- **Promise:** The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1.
- **Invariant template:** `uint256 r0 = exchangeRate(); accrueYield(); assert(exchangeRate() >= r0); assert(backing >= totalClaims);`
- **How it typically breaks:** Rate capped or computed with wrong units, free swaps, or backing drained by discounts.
- **Findings:** 1 (High 0, Medium 1); median n_finders 35; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** dust reserve check missing
- **Examples (fewest finders first):**
  - 2024-01-salty M-09 (Medium, n_finders=35): Remove Liquidity has missing reserve1 DUST check, which can make reserve1 to be less than DUST ([source](https://code4rena.com/reports/2024-01-salty))

### 35. [L01] Solvency on borrow
- **Promise:** A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once.
- **Invariant template:** `borrow(user, x); assert(healthFactor(user) >= MIN_HF); assert(countedCollateral(user) == realCollateral(user));`
- **How it typically breaks:** Missing health checks, double-counted collateral via licensing, or collateral value inflated by manipulating LP value.
- **Findings:** 1 (High 0, Medium 1); median n_finders 11; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** inflate LP value for bad debt
- **Examples (fewest finders first):**
  - 2024-01-salty M-27 (Medium, n_finders=11): Attacker Can Inflate LP Position Value To Create a Bad Debt Loan ([source](https://code4rena.com/reports/2024-01-salty))

### 36. [O04] Oracle correctness
- **Promise:** The price used is for the correct asset, route and decimals.
- **Invariant template:** `assert(price(asset) == referencePrice(asset) within tolerance);`
- **How it typically breaks:** Wrong feed asset (BTC vs WBTC), wrong multi-hop route, missing oracle for a token.
- **Findings:** 1 (High 0, Medium 1); median n_finders 12; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** wrong oracle asset
- **Examples (fewest finders first):**
  - 2024-01-salty M-30 (Medium, n_finders=12): Chainlink price feed uses BTC, not WBTC. In case of depegging, oracles will become easier to manipulate ([source](https://code4rena.com/reports/2024-01-salty))

### 37. [G10] Return-value checks
- **Promise:** Return values of token transfers/approvals and low-level calls are checked.
- **Invariant template:** `useTokenReturningFalse(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Unchecked transfer/approve results treat failures as success.
- **Findings:** 1 (High 0, Medium 1); median n_finders 20; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** unchecked low-level call
- **Examples (fewest finders first):**
  - 2023-08-goodentry M-08 (Medium, n_finders=20): Return value of low level call not checked ([source](https://code4rena.com/reports/2023-08-goodentry))


## NFT/marketplace/launchpad  (82 findings, 23 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 8 (4/4) | 2 | 0.88 | 9.3 | fuzz |
| 2 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 5 (1/4) | 1 | 1.00 | 5.5 | fuzz |
| 3 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 5 (3/2) | 2 | 0.80 | 5.45 | manual-review |
| 4 | F01 | Fees charged equal the configured fee on every path, and are taken from the right party. | 6 (1/5) | 1 | 0.67 | 5.4 | symbolic |
| 5 | G13 | Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed. | 6 (1/5) | 2 | 0.67 | 5.1 | manual-review |
| 6 | F02 | Collected fees and royalties reach the intended recipients in the intended proportions and are not stranded. | 6 (2/4) | 7 | 0.33 | 4.6 | symbolic |
| 7 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 6 (0/6) | 4 | 0.50 | 4.5 | fuzz |
| 8 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 4 (1/3) | 2 | 1.00 | 4.5 | fuzz |
| 9 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 3 (3/0) | 1 | 1.00 | 4.5 | fuzz |
| 10 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 4 (2/2) | 6.5 | 0.50 | 3.9 | fuzz |
| 11 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 5 (3/2) | 4 | 0.40 | 3.8 | fuzz |
| 12 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 5 (0/5) | 5 | 0.40 | 3.2 | fuzz |
| 13 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 4 (0/4) | 5.5 | 0.25 | 2.5 | manual-review |
| 14 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 2 (1/1) | 1 | 1.00 | 2.5 | symbolic |
| 15 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 2 (1/1) | 1.5 | 1.00 | 2.5 | fork-test |
| 16 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 3 (1/2) | 10 | 0.33 | 2.2 | manual-review |
| 17 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 1 (1/0) | 2 | 1.00 | 1.5 | manual-review |
| 18 | L06 | Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable. | 1 (1/0) | 2 | 1.00 | 1.5 | fuzz |
| 19 | X05 | Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494). | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 20 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 21 | F05 | Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 22 | D01 | Amounts and limits are normalised across tokens and chains with different decimals. | 2 (0/2) | 58.5 | 0.00 | 0.6 | symbolic |
| 23 | X03 | Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions). | 1 (1/0) | 24 | 0.00 | 0.45 | symbolic |

### 1. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 8 (High 4, Medium 4); median n_finders 2.0; crowd-miss 0.875
- **Tool hint:** fuzz
- **Root-cause variants seen:** circular array check wrong; merge tranches breaks accounting; missing accounting notification; offer validation wrong; participation accounting wrong; pending withdrawal accounting; queue accounting not cleared; undeployed assets accounting
- **Examples (fewest finders first):**
  - 2024-04-gondi H-07 (High, n_finders=1): deployWithdrawalQueue() need to clear _queueAccounting[lastQueueIndex] ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi H-08 (High, n_finders=1): Incorrect circular array check in _updatePendingWithdrawalWithQueue flow, causing received funds to be added to the wrong queues ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi M-18 (Medium, n_finders=1): distribute() when can’t repay all lenders, may lack of notification to LoanManager for accounting ([source](https://code4rena.com/reports/2024-04-gondi))

### 2. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 5 (High 1, Medium 4); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** expiry check wrong; hardcoded timestamp; min time calc insufficient; timing not recalculated; wrong end time
- **Examples (fewest finders first):**
  - 2024-04-gondi M-12 (Medium, n_finders=1): Pool.getMinTimeBetweenWithdrawalQueues current calculations may not be sufficient ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi M-15 (Medium, n_finders=1): confirmUnderwriter() need to recalculate getMinTimeBetweenWithdrawalQueues ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi M-16 (Medium, n_finders=1): distribute() uses the wrong end time to break maxSeniorRepayment ’s expectations ([source](https://code4rena.com/reports/2024-04-gondi))

### 3. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 5 (High 3, Medium 2); median n_finders 2; crowd-miss 0.8
- **Tool hint:** manual-review
- **Root-cause variants seen:** anyone removes terms; collateral token id not checked; distribute lacks access control; fake loan contract; guard missing validation
- **Examples (fewest finders first):**
  - 2024-04-gondi M-06 (Medium, n_finders=1): Anyone can remove existing term without queueing through setTerms() ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi M-10 (Medium, n_finders=1): Any liquidators can pretend to be a loan contract to validate offers, due to insufficient validation ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi H-03 (High, n_finders=2): Function distribute() lacks access control allowing anyone to spam and disrupt the pool’s accounting ([source](https://code4rena.com/reports/2024-04-gondi))

### 4. [F01] Fee correctness
- **Promise:** Fees charged equal the configured fee on every path, and are taken from the right party.
- **Invariant template:** `uint256 f0 = feeBalance(); trade(x); assert(feeBalance() - f0 == expectedFee(x, configuredFee));`
- **How it typically breaks:** Fees skipped on some paths (new positions, replacement), double-charged, or taken from the wrong address.
- **Findings:** 6 (High 1, Medium 5); median n_finders 1.0; crowd-miss 0.667
- **Tool hint:** symbolic
- **Root-cause variants seen:** cheaper flash loan; fee from wrong address; flash loan fee incorrect; protocol fee mis-accounted; protocol fee wrong; wrong protocol fee source
- **Examples (fewest finders first):**
  - 2024-04-gondi H-11 (High, n_finders=1): Incorrect protocol fee implementation results in outstandingValues to be mis-accounted in Pool.sol ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2023-04-caviar M-01 (Medium, n_finders=1): The buy function’s mechanism enables users to acquire flash loans at a cheaper fee rate. ([source](https://code4rena.com/reports/2023-04-caviar))
  - 2023-04-caviar M-16 (Medium, n_finders=1): PrivatePool.flashLoan() takes fee from the wrong address ([source](https://code4rena.com/reports/2023-04-caviar))

### 5. [G13] Signatures / replay
- **Promise:** Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed.
- **Invariant template:** `useSignature(sig); try useSignature(sig) { assert(false); } catch {}`
- **How it typically breaks:** Missing nonce/chain id, hash omits fields (e.g. fee), or EIP-712 domain wrong.
- **Findings:** 6 (High 1, Medium 5); median n_finders 2.0; crowd-miss 0.667
- **Tool hint:** manual-review
- **Root-cause variants seen:** EIP-712 incorrect; borrower signature reuse; hash missing fee; permit hijack; signature replay; signature reuse
- **Examples (fewest finders first):**
  - 2024-04-gondi H-17 (High, n_finders=1): refinanceFull / addNewTranche reusing a lender’s signature leads to unintended behavior ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-01-renft M-02 (Medium, n_finders=1): A malicious borrower can hijack any NFT with permit() function he rents. ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-04-gondi M-08 (Medium, n_finders=1): Borrower signature could be reused in emitLoan() ([source](https://code4rena.com/reports/2024-04-gondi))

### 6. [F02] Fee distribution
- **Promise:** Collected fees and royalties reach the intended recipients in the intended proportions and are not stranded.
- **Invariant template:** `assert(paidToFeeReceiver == collectedFees * configuredShare);`
- **How it typically breaks:** Fee receiver paid twice or not at all, royalty recipients short-changed, or fees stuck.
- **Findings:** 6 (High 2, Medium 4); median n_finders 7.0; crowd-miss 0.333
- **Tool hint:** symbolic
- **Root-cause variants seen:** fee not distributed; royalty accounting error; royalty receiver drains pool; royalty recipient steals; trigger fee stolen; unfair royalties
- **Examples (fewest finders first):**
  - 2023-04-caviar M-06 (Medium, n_finders=1): Flashloan fee is not distributed to the factory ([source](https://code4rena.com/reports/2023-04-caviar))
  - 2024-04-gondi H-05 (High, n_finders=2): triggerFee is stolen from other auctions during settleWithBuyout() ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2023-04-caviar H-01 (High, n_finders=5): Royalty receiver can drain a private pool ([source](https://code4rena.com/reports/2023-04-caviar))

### 7. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 6 (High 0, Medium 6); median n_finders 4.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** ERC721 DoS router; ERC777 DoS stop; blocklist stuck NFT; paused NFT blocks stop; royalty recipient rejects ETH; zero-value transfer revert
- **Examples (fewest finders first):**
  - 2023-04-caviar M-05 (Medium, n_finders=1): EthRouter.sell , EthRouter.deposit , and EthRouter.change functions can be DOS’ed for some ERC721 tokens ([source](https://code4rena.com/reports/2023-04-caviar))
  - 2024-01-renft M-05 (Medium, n_finders=2): DOS possible while stopping a rental with erc777 tokens ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-01-renft M-12 (Medium, n_finders=2): paused ERC721/ERC1155 could cause stopRent to revert, potentially causing issues for the lender. ([source](https://code4rena.com/reports/2024-01-renft))

### 8. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 4 (High 1, Medium 3); median n_finders 2.0; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** duration not checked; factory NFT prohibited; guard restricts ETH; max tranches exceeded
- **Examples (fewest finders first):**
  - 2024-04-gondi H-13 (High, n_finders=1): _processOffersFromExecutionData() lack of check executionData.duration<=offer.duration ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-01-renft M-09 (Medium, n_finders=2): Guard::checkTransaction restricts native ETH transfer from user’s safes ([source](https://code4rena.com/reports/2024-01-renft))
  - 2023-04-caviar M-12 (Medium, n_finders=2): Prohibition to create private pools with the factory NFT ([source](https://code4rena.com/reports/2023-04-caviar))

### 9. [G07] Reentrancy
- **Promise:** External calls and token callbacks cannot reenter to break state or guards.
- **Invariant template:** `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`
- **How it typically breaks:** Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts.
- **Findings:** 3 (High 3, Medium 0); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** missing nonReentrant; reentrancy hijack; reentry manipulates rate
- **Examples (fewest finders first):**
  - 2024-04-gondi H-14 (High, n_finders=1): mergeTranches() / refinancePartial() lack of nonReentrant ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi H-16 (High, n_finders=1): validateOffer() reentry to manipulate exchangeRate ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-01-renft H-03 (High, n_finders=3): An attacker can hijack any ERC1155 token he rents due to a design issue in reNFT via reentrancy exploitation ([source](https://code4rena.com/reports/2024-01-renft))

### 10. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 4 (High 2, Medium 2); median n_finders 6.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** lender freezes borrower tokens; partial offer locks assets; safe assets lost; tip malicious ERC20 locks assets
- **Examples (fewest finders first):**
  - 2024-01-renft H-01 (High, n_finders=2): All orders can be hijacked to lock rental assets forever by tipping a malicious ERC20 ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-01-renft H-07 (High, n_finders=3): Attacker can lock lender NFTs and ERC20 in the safe if the offer is set to partial ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-01-renft M-01 (Medium, n_finders=10): A malicious lender can freeze borrower’s ERC1155 tokens indefinitely because the guard can’t differentiate between rented and non-rented ERC1155 tokens in the borrower’s safe. ([source](https://code4rena.com/reports/2024-01-renft))

### 11. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 5 (High 3, Medium 2); median n_finders 4; crowd-miss 0.4
- **Tool hint:** fuzz
- **Root-cause variants seen:** borrow with others' collateral; flash loan steals pool tokens; owner arbitrary execution; steal rented NFT; tranche without borrower auth
- **Examples (fewest finders first):**
  - 2024-04-gondi M-02 (Medium, n_finders=1): A malicious user can take on a loan using an existing borrower’s collateral in refinanceFromLoanExecutionData() ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2023-04-caviar M-15 (Medium, n_finders=3): Pool tokens can be stolen via PrivatePool.flashLoan function from previous owner ([source](https://code4rena.com/reports/2023-04-caviar))
  - 2024-04-gondi H-12 (High, n_finders=4): addNewTranche() no authorization from borrower ([source](https://code4rena.com/reports/2024-04-gondi))

### 12. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 5 (High 0, Medium 5); median n_finders 5; crowd-miss 0.4
- **Tool hint:** fuzz
- **Root-cause variants seen:** bid DoS; empty terms front-run; gas limit on stop; lender griefs payment; stop mechanism DoS
- **Examples (fewest finders first):**
  - 2024-04-gondi M-11 (Medium, n_finders=2): AuctionLoanLiquidator#placeBid can be DoS ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi M-07 (Medium, n_finders=3): Attacker can front-run and pass in empty terms, making it impossible to confirmTerms() ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-01-renft M-03 (Medium, n_finders=5): Risk of DoS when stoping large rental orders due to block gas limit ([source](https://code4rena.com/reports/2024-01-renft))

### 13. [G12] Initialisation / deployment / upgrades
- **Promise:** Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions.
- **Invariant template:** `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`
- **How it typically breaks:** Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses.
- **Findings:** 4 (High 0, Medium 4); median n_finders 5.5; crowd-miss 0.25
- **Tool hint:** manual-review
- **Root-cause variants seen:** blacklisted extension stuck; module upgrade bricks rentals; old guard persists; predictable pool address
- **Examples (fewest finders first):**
  - 2024-01-renft M-10 (Medium, n_finders=3): The owners of a rental safe can continue to use the old guard policy contract for as long as they want, regardless of a new guard policy upgrade ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-01-renft M-07 (Medium, n_finders=4): Upgrading modules via executeAction() will brick all existing rentals ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-01-renft M-16 (Medium, n_finders=7): Blacklisted extensions can’t be disabled for rental safes ([source](https://code4rena.com/reports/2024-01-renft))

### 14. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 2 (High 1, Medium 1); median n_finders 1.0; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** divide before multiply; interest calc inaccurate
- **Examples (fewest finders first):**
  - 2024-04-gondi H-02 (High, n_finders=1): Division before multiplication could lead to users losing 50% in WithdrawalQueue ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi M-14 (Medium, n_finders=1): loanLiquidation() calculation of interest is not accurate ([source](https://code4rena.com/reports/2024-04-gondi))

### 15. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 2 (High 1, Medium 1); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** front-run blocks repay; race settle vs bid
- **Examples (fewest finders first):**
  - 2024-04-gondi M-19 (Medium, n_finders=1): Bidders might lose funds due to possible racing condition between settleWithBuyout and placeBid ([source](https://code4rena.com/reports/2024-04-gondi))
  - 2024-04-gondi H-10 (High, n_finders=2): The attackers front-running repayloans so that the debt cannot be repaid ([source](https://code4rena.com/reports/2024-04-gondi))

### 16. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 3 (High 1, Medium 2); median n_finders 10; crowd-miss 0.333
- **Tool hint:** manual-review
- **Root-cause variants seen:** deletion order wrong; router multiple changes; wrong offset constant
- **Examples (fewest finders first):**
  - 2024-01-renft M-06 (Medium, n_finders=3): Incorrect ordering for deletion allows to flash steal rented NFT’s ([source](https://code4rena.com/reports/2024-01-renft))
  - 2024-01-renft H-04 (High, n_finders=10): Incorrect gnosis_safe_disable_module_offset constant leads to removing the rental safe’s module without verification ([source](https://code4rena.com/reports/2024-01-renft))
  - 2023-04-caviar M-02 (Medium, n_finders=14): EthRouter can’t perform multiple changes ([source](https://code4rena.com/reports/2023-04-caviar))

### 17. [G06] Pause / restriction enforcement
- **Promise:** Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds.
- **Invariant template:** `pause(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals.
- **Findings:** 1 (High 1, Medium 0); median n_finders 2; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** bypass invariant checks
- **Examples (fewest finders first):**
  - 2024-01-renft H-06 (High, n_finders=2): Escrow contract can be drained by creating rentals that bypass execution invariant checks ([source](https://code4rena.com/reports/2024-01-renft))

### 18. [L06] Debt integrity
- **Promise:** Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable.
- **Invariant template:** `uint256 d0 = debt(user); action(); assert(debt(user) >= d0 - repaid);`
- **How it typically breaks:** Debt erased for free, mode changes disabling repayment, or borrowers escaping liquidation through side paths.
- **Findings:** 1 (High 1, Medium 0); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** liquidation not called on buyout
- **Examples (fewest finders first):**
  - 2024-04-gondi H-06 (High, n_finders=2): Function settleWithBuyout() does not call LoanManager.loanLiquidation() during a buyout ([source](https://code4rena.com/reports/2024-04-gondi))

### 19. [X05] Standard compliance
- **Promise:** Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494).
- **Invariant template:** `run ERC-4626 property tests;`
- **How it typically breaks:** Preview/max functions wrong, metadata non-compliance, decimals misreported.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** tokenURI for unminted
- **Examples (fewest finders first):**
  - 2023-04-caviar M-17 (Medium, n_finders=3): The tokenURI method does not check if the NFT has been minted and returns data for the contract that may be a fake NFT ([source](https://code4rena.com/reports/2023-04-caviar))

### 20. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** fees never transferred
- **Examples (fewest finders first):**
  - 2024-04-gondi M-05 (Medium, n_finders=3): Collected fees are never transferred out of Pool contract ([source](https://code4rena.com/reports/2024-04-gondi))

### 21. [F05] Economic design
- **Promise:** Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended.
- **Invariant template:** `uint256 v0 = attackerValue(); sequence(); assert(attackerValue() <= v0 + tol);`
- **How it typically breaks:** Bond discounts drain reserves, large exercises get excess discounts, or setup allows instant arbitrage.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** large reallocation bonus
- **Examples (fewest finders first):**
  - 2024-04-gondi M-13 (Medium, n_finders=1): confirmBaseInterestAllocator() change BaseInterestAllocator may pay large getReallocationBonus ([source](https://code4rena.com/reports/2024-04-gondi))

### 22. [D01] Decimal normalisation
- **Promise:** Amounts and limits are normalised across tokens and chains with different decimals.
- **Invariant template:** `assert(normalise(amount, decimalsA) == normalise(equivalentAmount, decimalsB));`
- **How it typically breaks:** Per-user limits bypassed when the currency has fewer decimals, or valuations wrong across chains.
- **Findings:** 2 (High 0, Medium 2); median n_finders 58.5; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** decimal mismatch bypasses limit; low decimal fee quote fails
- **Examples (fewest finders first):**
  - 2023-04-caviar M-04 (Medium, n_finders=25): changeFeeQuote will fail for low decimal ERC20 tokens ([source](https://code4rena.com/reports/2023-04-caviar))
  - 2025-02-rova M-01 (Medium, n_finders=92): `maxTokenAmountPerUser` limit can be bypassed when currency token has less decimals than the launch token. ([source](https://github.com/sherlock-audit/2025-02-rova-judging/blob/main/README.md))

### 23. [X03] Arithmetic safety
- **Promise:** Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions).
- **Invariant template:** `use extreme values; assert(no revert from overflow && result correct);`
- **How it typically breaks:** Silent overflow in reserves, underflow locking deposits, unsafe uint128 casts, compiler bugs.
- **Findings:** 1 (High 1, Medium 0); median n_finders 24; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** silent overflow reserves
- **Examples (fewest finders first):**
  - 2023-04-caviar H-03 (High, n_finders=24): Risk of silent overflow in reserves update ([source](https://code4rena.com/reports/2023-04-caviar))


## bridges/cross-chain  (92 findings, 26 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | B04 | One malicious or stuck message, observer or chain cannot halt the bridge or block other messages. | 10 (4/6) | 1 | 0.90 | 11.6 | manual-review |
| 2 | B03 | Cross-chain messages are delivered to the intended destination with the user's specified payload, sender and gas, and only via whitelisted handlers. | 13 (6/7) | 6 | 0.46 | 10.45 | manual-review |
| 3 | B02 | All inbound cross-chain transactions and events are observed and processed, including internal txs and reorgs. | 8 (2/6) | 1.5 | 1.00 | 9.0 | manual-review |
| 4 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 11 (2/9) | 4 | 0.46 | 8.45 | fuzz |
| 5 | B01 | Each cross-chain message, transaction or withdrawal is processed at most once. | 8 (4/4) | 2.5 | 0.62 | 7.5 | fuzz |
| 6 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 6 (1/5) | 2 | 0.67 | 5.7 | manual-review |
| 7 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 3 (2/1) | 2 | 1.00 | 4.0 | manual-review |
| 8 | B05 | Cross-chain message status reflects the real outcome on the destination, and failures trigger refunds. | 4 (4/0) | 5.5 | 0.25 | 3.75 | manual-review |
| 9 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 3 (1/2) | 2 | 1.00 | 3.5 | fuzz |
| 10 | X02 | Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs. | 3 (1/2) | 1 | 1.00 | 3.5 | fork-test |
| 11 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 3 (0/3) | 1 | 1.00 | 3.0 | fuzz |
| 12 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 3 (0/3) | 1 | 0.67 | 2.6 | manual-review |
| 13 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 2 (0/2) | 2.5 | 1.00 | 2.0 | fuzz |
| 14 | D01 | Amounts and limits are normalised across tokens and chains with different decimals. | 2 (0/2) | 2 | 1.00 | 2.0 | symbolic |
| 15 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 2 (0/2) | 5 | 0.50 | 1.6 | manual-review |
| 16 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 1 (1/0) | 2 | 1.00 | 1.5 | fuzz |
| 17 | V02 | Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state. | 1 (1/0) | 3 | 1.00 | 1.5 | fuzz |
| 18 | G13 | Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed. | 1 (1/0) | 2 | 1.00 | 1.5 | manual-review |
| 19 | F05 | Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 20 | F01 | Fees charged equal the configured fee on every path, and are taken from the right party. | 1 (0/1) | 2 | 1.00 | 1.0 | symbolic |
| 21 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 22 | A05 | The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 23 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 24 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 1 (0/1) | 4 | 0.00 | 0.6 | fuzz |
| 25 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 1 (0/1) | 5 | 0.00 | 0.6 | fuzz |
| 26 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 1 (1/0) | 30 | 0.00 | 0.45 | fuzz |

### 1. [B04] Cross-chain liveness
- **Promise:** One malicious or stuck message, observer or chain cannot halt the bridge or block other messages.
- **Invariant template:** `injectBadMessage(); assert(otherMessagesProcessed);`
- **How it typically breaks:** Unbroadcastable outbound tx blocks queue, observer spam, nonce voter broken.
- **Findings:** 10 (High 4, Medium 6); median n_finders 1.0; crowd-miss 0.9
- **Tool hint:** manual-review
- **Root-cause variants seen:** RPC websocket DoS; gas update skipped; malicious inbound blocks processing; module address halts chain; nonce voter broken halts chain; observer griefs gas; observer halts chain; observer spam gas price votes
- **Examples (fewest finders first):**
  - 2023-11-zetachain H-07 (High, n_finders=1): Outbound transactions that can not be broadcasted to an external EVM chain cause a Denial of Service of all outgoing transactions to this chain ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-02 (Medium, n_finders=1): JSON-RPC DoS through Websockets ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-10 (Medium, n_finders=1): A single malicious observer can exploit the infinite gas meter to grief ZetaChain blocks without proper gas compensation ([source](https://code4rena.com/reports/2023-11-zetachain))

### 2. [B03] Message delivery integrity
- **Promise:** Cross-chain messages are delivered to the intended destination with the user's specified payload, sender and gas, and only via whitelisted handlers.
- **Invariant template:** `send(msg); assert(deliveredPayload == msg.payload && deliveredSender == msg.sender);`
- **How it typically breaks:** User message or gas limit ignored, wrong sender, invalid token/handler, or callbacks manipulated.
- **Findings:** 13 (High 6, Medium 7); median n_finders 6; crowd-miss 0.462
- **Tool hint:** manual-review
- **Root-cause variants seen:** callback manipulated; destination not whitelisted; gas limit ignored; handler validation inconsistent; invalid parameters; invalid token address; message ordering; method validation missing
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-15 (Medium, n_finders=1): Observer can halt outbound cctxs and steal funds ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-20 (Medium, n_finders=1): Lack of message ordering may lead to failed transactions ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain H-06 (High, n_finders=2): zEVM cross-chain messages ignore the user-specified message and prevent calling the destination contract ([source](https://code4rena.com/reports/2023-11-zetachain))

### 3. [B02] Inbound observation completeness
- **Promise:** All inbound cross-chain transactions and events are observed and processed, including internal txs and reorgs.
- **Invariant template:** `emitInbound(); assert(processed);`
- **How it typically breaks:** Internal txs not observed, multiple events in one tx mishandled, reorgs, or fake events blocking processing.
- **Findings:** 8 (High 2, Medium 6); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** confirmation bypass; fake events block queue; internal txs not observed; missed inbound txs; multiple events not processed; permissionless validation broken; reorg not handled; tracker limited hashes
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-03 (Medium, n_finders=1): AddToInTxTracker doens’t allow permissionless tx validation for Bitcoin chain, InTxTracker permissionless tx validation for Bitcoin chain will always fail ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-04 (Medium, n_finders=1): AddBlockHeader Cannot Cope with Reorgs ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-19 (Medium, n_finders=1): Inbound transactions submitted to the InTxTracker that contain multiple ZetaSent and Deposited events are not processed correctly by the observers resulting in a loss of funds ([source](https://code4rena.com/reports/2023-11-zetachain))

### 4. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 11 (High 2, Medium 9); median n_finders 4; crowd-miss 0.455
- **Tool hint:** fuzz
- **Root-cause variants seen:** burn before confirm loses tokens; fallback not payable; gas refund wrong address; loss during force deployment; modes unusable; native transfer proposal fails; no refund for failed gas payment; no refund mechanism
- **Examples (fewest finders first):**
  - 2023-03-zksync M-05 (Medium, n_finders=1): Losing fund during force deployment ([source](https://code4rena.com/reports/2023-03-zksync))
  - 2023-11-zetachain M-12 (Medium, n_finders=1): ERC-20 deposit cctxs are refunded to the EOA instead of an intermediary contract ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-03-zksync M-03 (Medium, n_finders=2): DefaultAccount#fallback lack payable ([source](https://code4rena.com/reports/2023-03-zksync))

### 5. [B01] Cross-chain replay protection
- **Promise:** Each cross-chain message, transaction or withdrawal is processed at most once.
- **Invariant template:** `process(msg); try process(msg) { assert(false); } catch {}`
- **How it typically breaks:** Processed messages resubmitted, duplicate validator signatures counted, executed txs re-added, or confirmation races.
- **Findings:** 8 (High 4, Medium 4); median n_finders 2.5; crowd-miss 0.625
- **Tool hint:** fuzz
- **Root-cause variants seen:** duplicate validator signatures; executed tx re-added; processed message resubmitted; proposal executed repeatedly; race double spend; replay risk; required validators stale; voting index inconsistency
- **Examples (fewest finders first):**
  - 2023-11-zetachain H-11 (High, n_finders=1): Outbound Confirmation Tracker Race Condition Leads to a Double Spend ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain H-12 (High, n_finders=1): Inconsistent Voting Index Leads to Double Spends in Future ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2024-08-chakra M-08 (Medium, n_finders=1): The receive_cross_chain_msg function has potential replay attack risks ([source](https://code4rena.com/reports/2024-08-chakra))

### 6. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 6 (High 1, Medium 5); median n_finders 2.0; crowd-miss 0.667
- **Tool hint:** manual-review
- **Root-cause variants seen:** deployer retains spoof power; direct system contract calls; excessive manager authority; onlySelf bypass; tx.origin instead of caller; unwhitelist unusable
- **Examples (fewest finders first):**
  - 2023-03-zksync H-01 (High, n_finders=1): The call to MsgValueSimulator with non zero msg.value will call to sender itself which will bypass the onlySelf check ([source](https://code4rena.com/reports/2023-03-zksync))
  - 2023-11-zetachain M-30 (Medium, n_finders=1): The unwhitelist function of ERC20Custody cannot be invoked. ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-07-axelar M-06 (Medium, n_finders=2): Deployer wallet retains ability to spoof validated senders after ownership transfer ([source](https://code4rena.com/reports/2023-07-axelar))

### 7. [G06] Pause / restriction enforcement
- **Promise:** Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds.
- **Invariant template:** `pause(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals.
- **Findings:** 3 (High 2, Medium 1); median n_finders 2; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** disable outbound ineffective; pause bypass; paused contracts lose user funds
- **Examples (fewest finders first):**
  - 2023-11-zetachain H-13 (High, n_finders=2): User funds can be lost in favor of Zeta protocol during a CCTX due to contracts being paused ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-26 (Medium, n_finders=2): ZRC20 Token Pause Check Bypass ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain H-05 (High, n_finders=3): Disabling outbound transactions is ineffective and allows for Zeta token theft ([source](https://code4rena.com/reports/2023-11-zetachain))

### 8. [B05] Cross-chain status correctness
- **Promise:** Cross-chain message status reflects the real outcome on the destination, and failures trigger refunds.
- **Invariant template:** `failOnDestination(); assert(status == FAILED); assert(refunded);`
- **How it typically breaks:** Status always success, callback failure ignored, tokens burned despite failure.
- **Findings:** 4 (High 4, Medium 0); median n_finders 5.5; crowd-miss 0.25
- **Tool hint:** manual-review
- **Root-cause variants seen:** callback not processed; payload type spoof; settled and burned on failure; status always success
- **Examples (fewest finders first):**
  - 2024-08-chakra H-08 (High, n_finders=3): In settlement.cairo::receive_cross_chain_msg - the payload_type can be passed by the user, confusing offchain systems ([source](https://code4rena.com/reports/2024-08-chakra))
  - 2024-08-chakra H-04 (High, n_finders=5): In settlement.cairo::receive_cross_chain_msg - the message will always be marked with Status::SUCCESS ([source](https://code4rena.com/reports/2024-08-chakra))
  - 2024-08-chakra H-05 (High, n_finders=6): settlement.cairo doesn’t process callback correctly leading to CrossChainMsgStatus marked as SUCCESS even if it failed on destination chain ([source](https://code4rena.com/reports/2024-08-chakra))

### 9. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** ERC777 callback stealing; fee-on-transfer accounting; flow limit broken for ERC777
- **Examples (fewest finders first):**
  - 2023-07-axelar M-10 (Medium, n_finders=1): Contracts are vulnerable to fee-on-transfer accounting-related issues ([source](https://code4rena.com/reports/2023-07-axelar))
  - 2023-07-axelar H-02 (High, n_finders=2): ERC777 and similar token implementations allow a stealing of funds when transferring tokens ([source](https://code4rena.com/reports/2023-07-axelar))
  - 2023-07-axelar M-02 (Medium, n_finders=3): TokenManager ’s flow limit logic is broken for ERC777 tokens ([source](https://code4rena.com/reports/2023-07-axelar))

### 10. [X02] External integration
- **Promise:** Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs.
- **Invariant template:** `integrate(); assert(success && result matches spec);`
- **How it typically breaks:** Obsolete staking assumptions, wrong router methods, chain-specific differences, assumed 1:1 pegs.
- **Findings:** 3 (High 1, Medium 2); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** WETH swap incompatibility; non-EVM address unsupported; wrong router method
- **Examples (fewest finders first):**
  - 2023-11-zetachain H-10 (High, n_finders=1): In ZetaTokenConsumerTrident.strategy.sol, swapping zeta for other tokens will always revert due to incorrect exactInputSingle router method being used ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-09 (Medium, n_finders=1): Direct WETH swap fails due to incompatibility with ZetaTokenConsumerUniV3 & ZetaTokenConsumerPancakeV3 ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-07-axelar M-09 (Medium, n_finders=3): InterchainProposalExecutor.sol doesn’t support non-evm address as caller or sender ([source](https://code4rena.com/reports/2023-07-axelar))

### 11. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 3 (High 0, Medium 3); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** in-transit counted settled; mint/backing mismatch; supply checker error
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-17 (Medium, n_finders=1): Zeta token supply checker incorrectly classifies in-transit cctxs as settled resulting in misleading checks ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2024-08-chakra M-09 (Medium, n_finders=1): Bridging from Starknet to Starknet causes mismatch between minted ckrBTC and BTC transferred to MuSig2 ([source](https://code4rena.com/reports/2024-08-chakra))
  - 2023-11-zetachain M-32 (Medium, n_finders=2): ZetaSupplyChecker calculation error ([source](https://code4rena.com/reports/2023-11-zetachain))

### 12. [G12] Initialisation / deployment / upgrades
- **Promise:** Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions.
- **Invariant template:** `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`
- **How it typically breaks:** Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses.
- **Findings:** 3 (High 0, Medium 3); median n_finders 1; crowd-miss 0.667
- **Tool hint:** manual-review
- **Root-cause variants seen:** force deploy breaks constructor; genesis nonce wrong; upgrade loses state
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-23 (Medium, n_finders=1): Incorrect genesis initialization of pending nonces ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-11-zetachain M-28 (Medium, n_finders=1): UpdateSystemContract is not copying gasPriceByChainId state variable to the new upgraded which will halt ZRC20 token withdraw until system contract is updated accordingly ([source](https://code4rena.com/reports/2023-11-zetachain))
  - 2023-03-zksync M-01 (Medium, n_finders=5): deploying contracts with forceDeployOnAddress will break contracts when callConstructor is false ([source](https://code4rena.com/reports/2023-03-zksync))

### 13. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 2 (High 0, Medium 2); median n_finders 2.5; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** ballot spam; flow limit DoS
- **Examples (fewest finders first):**
  - 2023-07-axelar M-01 (Medium, n_finders=2): Interchain token transfer can be dossed due to flow limit ([source](https://code4rena.com/reports/2023-07-axelar))
  - 2023-11-zetachain M-05 (Medium, n_finders=3): Limited Voting Options Allow Ballot Creation Spam ([source](https://code4rena.com/reports/2023-11-zetachain))

### 14. [D01] Decimal normalisation
- **Promise:** Amounts and limits are normalised across tokens and chains with different decimals.
- **Invariant template:** `assert(normalise(amount, decimalsA) == normalise(equivalentAmount, decimalsB));`
- **How it typically breaks:** Per-user limits bypassed when the currency has fewer decimals, or valuations wrong across chains.
- **Findings:** 2 (High 0, Medium 2); median n_finders 2.0; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** decimals differ across chains; wrong decimals
- **Examples (fewest finders first):**
  - 2023-07-axelar M-08 (Medium, n_finders=1): Insufficient support for tokens with different decimals on different chains lead to loss of funds on cross-chain bridging ([source](https://code4rena.com/reports/2023-07-axelar))
  - 2024-08-chakra M-04 (Medium, n_finders=3): Incorrect Decimals Setting for ckrBTC Token May Lead to User Confusion and Inaccurate Transaction Amounts ([source](https://code4rena.com/reports/2024-08-chakra))

### 15. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 2 (High 0, Medium 2); median n_finders 5.0; crowd-miss 0.5
- **Tool hint:** manual-review
- **Root-cause variants seen:** lowercase conversion wrong; wrong contract assigned
- **Examples (fewest finders first):**
  - 2023-07-axelar M-03 (Medium, n_finders=3): RemoteAddressValidator can incorrectly convert addresses to lowercase ([source](https://code4rena.com/reports/2023-07-axelar))
  - 2024-08-chakra M-05 (Medium, n_finders=7): Settlement contract is mistakenly used for the handler contract when assigning ReceivedCrossChainTx struct ([source](https://code4rena.com/reports/2024-08-chakra))

### 16. [G07] Reentrancy
- **Promise:** External calls and token callbacks cannot reenter to break state or guards.
- **Invariant template:** `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`
- **How it typically breaks:** Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts.
- **Findings:** 1 (High 1, Medium 0); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** reentrancy in express receive
- **Examples (fewest finders first):**
  - 2023-07-axelar H-01 (High, n_finders=2): expressReceiveToken can be abused using reentry ([source](https://code4rena.com/reports/2023-07-axelar))

### 17. [V02] Voting-power accounting
- **Promise:** Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state.
- **Invariant template:** `assert(votingPower(user, t) == expectedDecay(lock(user), t));`
- **How it typically breaks:** Stale checkpoints, voting ignoring lock end, delegated votes locked after expiry, removed gauges losing power.
- **Findings:** 1 (High 1, Medium 0); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** duplicate observer forfeits rewards
- **Examples (fewest finders first):**
  - 2023-11-zetachain H-08 (High, n_finders=3): Tombstoned observer can maliciously add a duplicate observer address resulting in forfeiting voting rewards of targeted observers ([source](https://code4rena.com/reports/2023-11-zetachain))

### 18. [G13] Signatures / replay
- **Promise:** Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed.
- **Invariant template:** `useSignature(sig); try useSignature(sig) { assert(false); } catch {}`
- **How it typically breaks:** Missing nonce/chain id, hash omits fields (e.g. fee), or EIP-712 domain wrong.
- **Findings:** 1 (High 1, Medium 0); median n_finders 2; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** TSS key hash collision
- **Examples (fewest finders first):**
  - 2023-11-zetachain H-14 (High, n_finders=2): TSS Key Voting Hash Collision ([source](https://code4rena.com/reports/2023-11-zetachain))

### 19. [F05] Economic design
- **Promise:** Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended.
- **Invariant template:** `uint256 v0 = attackerValue(); sequence(); assert(attackerValue() <= v0 + tol);`
- **How it typically breaks:** Bond discounts drain reserves, large exercises get excess discounts, or setup allows instant arbitrage.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** gas coin arbitrage
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-01 (Medium, n_finders=1): Gas Coin Setup Result In Immediate Profitable Arbitrage ([source](https://code4rena.com/reports/2023-11-zetachain))

### 20. [F01] Fee correctness
- **Promise:** Fees charged equal the configured fee on every path, and are taken from the right party.
- **Invariant template:** `uint256 f0 = feeBalance(); trade(x); assert(feeBalance() - f0 == expectedFee(x, configuredFee));`
- **How it typically breaks:** Fees skipped on some paths (new positions, replacement), double-charged, or taken from the wrong address.
- **Findings:** 1 (High 0, Medium 1); median n_finders 2; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** arbitrary gas limit lowers fees
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-16 (Medium, n_finders=2): Arbitrary destination gas limit for CoinType_Zeta cctxs results in paying lower gas fees ([source](https://code4rena.com/reports/2023-11-zetachain))

### 21. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** lagging gas price
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-22 (Medium, n_finders=3): Lagging median gas price when the set of observers changes ([source](https://code4rena.com/reports/2023-11-zetachain))

### 22. [A05] Exchange-rate / backing monotonicity
- **Promise:** The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1.
- **Invariant template:** `uint256 r0 = exchangeRate(); accrueYield(); assert(exchangeRate() >= r0); assert(backing >= totalClaims);`
- **How it typically breaks:** Rate capped or computed with wrong units, free swaps, or backing drained by discounts.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** supply inflation
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-24 (Medium, n_finders=1): Zeta Supply Inflation on Deploy Fungible Gas Coin ([source](https://code4rena.com/reports/2023-11-zetachain))

### 23. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** index out of range
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-34 (Medium, n_finders=3): Possible index out of range in GetVoterIndex could cause ballot to never finalize due to panic ([source](https://code4rena.com/reports/2023-11-zetachain))

### 24. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 1 (High 0, Medium 1); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** time-sensitive contracts
- **Examples (fewest finders first):**
  - 2023-03-zksync M-04 (Medium, n_finders=4): Time-sensitive contracts deployed on zkSync ([source](https://code4rena.com/reports/2023-03-zksync))

### 25. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 1 (High 0, Medium 1); median n_finders 5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** gas payment slippage
- **Examples (fewest finders first):**
  - 2023-11-zetachain M-06 (Medium, n_finders=5): PayGasFeeInZetaAndUpdateCctx() is prone to slippage, causing sender overpays the revert gas and lose returned funds ([source](https://code4rena.com/reports/2023-11-zetachain))

### 26. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 1 (High 1, Medium 0); median n_finders 30; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** anyone manipulates nonce
- **Examples (fewest finders first):**
  - 2024-08-chakra H-07 (High, n_finders=30): Anyone can manipulate user nonce ( nonce_manager ) in settlement contract ([source](https://code4rena.com/reports/2024-08-chakra))


## governance/voting-escrow  (20 findings, 12 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 4 (1/3) | 2 | 0.75 | 4.1 | fuzz |
| 2 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 2 (2/0) | 2 | 1.00 | 3.0 | manual-review |
| 3 | V02 | Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state. | 4 (2/2) | 8 | 0.50 | 2.9 | fuzz |
| 4 | V01 | Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated. | 2 (2/0) | 12.5 | 0.00 | 1.35 | fuzz |
| 5 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 6 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 7 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 1 (0/1) | 1 | 1.00 | 1.0 | fork-test |
| 8 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 9 | V03 | Governance processes (voting, proposals, gauge setup) can proceed and finalise as designed. | 1 (1/0) | 10 | 0.00 | 0.9 | manual-review |
| 10 | R04 | Rewards are proportional to stake and time staked: new entrants don't get past rewards, and users get their full earned share. | 1 (1/0) | 12 | 0.00 | 0.45 | fuzz |
| 11 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 1 (1/0) | 21 | 0.00 | 0.45 | fuzz |
| 12 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 1 (0/1) | 18 | 0.00 | 0.3 | fuzz |

### 1. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 4 (High 1, Medium 3); median n_finders 2.0; crowd-miss 0.75
- **Tool hint:** fuzz
- **Root-cause variants seen:** action spam DoS; disapprover gas griefs executor; force fail action; gauge functions DoS
- **Examples (fewest finders first):**
  - 2023-08-verwa H-05 (High, n_finders=2): It is possible to DoS all the functions related to some gauge in GaugeController ([source](https://code4rena.com/reports/2023-08-verwa))
  - 2023-06-llama M-02 (Medium, n_finders=2): User with disapproval role can gas grief the action executor ([source](https://code4rena.com/reports/2023-06-llama))
  - 2023-03-aragon M-01 (Medium, n_finders=2): User may force fail the action from the DAO:execute ([source](https://code4rena.com/reports/2023-03-aragon))

### 2. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 2 (High 2, Medium 0); median n_finders 2.0; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** anyone changes thresholds; checkpoint lacks access control
- **Examples (fewest finders first):**
  - 2023-08-verwa H-07 (High, n_finders=1): lack of access control in LendingLedger.sol#checkpoint_lender and function checkpoint_market ([source](https://code4rena.com/reports/2023-08-verwa))
  - 2023-06-llama H-02 (High, n_finders=3): Anyone can change approval/disapproval threshold for any action using LlamaRelativeQuorum strategy ([source](https://code4rena.com/reports/2023-06-llama))

### 3. [V02] Voting-power accounting
- **Promise:** Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state.
- **Invariant template:** `assert(votingPower(user, t) == expectedDecay(lock(user), t));`
- **How it typically breaks:** Stale checkpoints, voting ignoring lock end, delegated votes locked after expiry, removed gauges losing power.
- **Findings:** 4 (High 2, Medium 2); median n_finders 8.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** delegated votes locked after expiry; removed gauge loses voting power; snapshot desync; wrong bias variable
- **Examples (fewest finders first):**
  - 2023-08-verwa M-03 (Medium, n_finders=1): Replace old_sum_bias by old_bias ([source](https://code4rena.com/reports/2023-08-verwa))
  - 2023-03-aragon M-03 (Medium, n_finders=2): createProposal snapshot block can temporarily desync with minApproval / minVotingPower ([source](https://code4rena.com/reports/2023-03-aragon))
  - 2023-08-verwa H-08 (High, n_finders=14): If governance removes a gauge, user’s voting power for that gauge will be lost ([source](https://code4rena.com/reports/2023-08-verwa))

### 4. [V01] Vote integrity
- **Promise:** Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated.
- **Invariant template:** `vote(user); try vote(user) { } catch {}; assert(tally == sum of unique voting power);`
- **How it typically breaks:** Repeated voting, reuse of voting tokens, wrong approvals counted, or supply burns lowering thresholds.
- **Findings:** 2 (High 2, Medium 0); median n_finders 12.5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** vote infinite times; wrong votes counted
- **Examples (fewest finders first):**
  - 2023-06-llama H-01 (High, n_finders=5): In LlamaRelativeQuorum , the governance result might be incorrect as it counts the wrong approval/disapproval ([source](https://code4rena.com/reports/2023-06-llama))
  - 2023-08-verwa H-02 (High, n_finders=20): Voters from VotingEscrow can vote infinite times in vote for gauge_weights() of GaugeController ([source](https://code4rena.com/reports/2023-08-verwa))

### 5. [G12] Initialisation / deployment / upgrades
- **Promise:** Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions.
- **Invariant template:** `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`
- **How it typically breaks:** Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** cannot upgrade
- **Examples (fewest finders first):**
  - 2023-03-aragon M-02 (Medium, n_finders=1): MerkleMinter created through TokenFactory cannot be upgraded ([source](https://code4rena.com/reports/2023-03-aragon))

### 6. [G07] Reentrancy
- **Promise:** External calls and token callbacks cannot reenter to break state or guards.
- **Invariant template:** `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`
- **How it typically breaks:** Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** reentrancy in execute
- **Examples (fewest finders first):**
  - 2023-03-aragon M-04 (Medium, n_finders=1): DAO.execute ( bytes32 , Action[] , uint256 ) is vulnerable to re-entrancy attacks ([source](https://code4rena.com/reports/2023-03-aragon))

### 7. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** front-run weight change
- **Examples (fewest finders first):**
  - 2023-08-verwa M-01 (Medium, n_finders=1): Users can front-run calls to change_gauge_weight to gain extra voting power ([source](https://code4rena.com/reports/2023-08-verwa))

### 8. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** lock alignment wrong
- **Examples (fewest finders first):**
  - 2023-08-verwa M-02 (Medium, n_finders=1): Upon IncreaseAmount the lock may not align to the nearest weekly increment ([source](https://code4rena.com/reports/2023-08-verwa))

### 9. [V03] Governance liveness
- **Promise:** Governance processes (voting, proposals, gauge setup) can proceed and finalise as designed.
- **Invariant template:** `assert(canVote && canFinalize);`
- **How it typically breaks:** Votes blocked by bribe rewarders, uninitialized gauges, or voting periods too short.
- **Findings:** 1 (High 1, Medium 0); median n_finders 10; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** gauge initial value unset
- **Examples (fewest finders first):**
  - 2023-08-verwa H-03 (High, n_finders=10): When adding a gauge, its initial value has to be set by an admin or all voting power towards it will be lost ([source](https://code4rena.com/reports/2023-08-verwa))

### 10. [R04] Proportional accrual
- **Promise:** Rewards are proportional to stake and time staked: new entrants don't get past rewards, and users get their full earned share.
- **Invariant template:** `deposit(alice, t0); skip(dt); deposit(bob, t1); assert(earned(bob) == 0 || earned(bob) <= rewardsSince(t1));`
- **How it typically breaks:** Reward-per-token not checkpointed on entry, first LP takes initial rewards, or reward share mis-split.
- **Findings:** 1 (High 1, Medium 0); median n_finders 12; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** reward without required deposit time
- **Examples (fewest finders first):**
  - 2023-08-verwa H-01 (High, n_finders=12): User doesn’t have to deposit for a week into the market to get their weekly reward from the LendingLedger ([source](https://code4rena.com/reports/2023-08-verwa))

### 11. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 1 (High 1, Medium 0); median n_finders 21; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** forced long lock to undelegate
- **Examples (fewest finders first):**
  - 2023-08-verwa H-06 (High, n_finders=21): Users may be forced into long lock times to be able to undelegate back to themselves ([source](https://code4rena.com/reports/2023-08-verwa))

### 12. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 1 (High 0, Medium 1); median n_finders 18; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** cannot execute ETH actions
- **Examples (fewest finders first):**
  - 2023-06-llama M-01 (Medium, n_finders=18): It is not possible to execute actions that require ETH (or other protocol token) ([source](https://code4rena.com/reports/2023-06-llama))


## lending/borrowing  (105 findings, 44 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 6 (0/6) | 2 | 0.83 | 5.6 | fuzz |
| 2 | L06 | Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable. | 5 (1/4) | 1 | 0.80 | 5.1 | fuzz |
| 3 | A03 | Moving, splitting, merging or memorialising a position keeps exactly one correct record of it (amount, index, deposit time). | 4 (3/1) | 2.5 | 0.75 | 4.9 | fuzz |
| 4 | L02 | Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation. | 4 (1/3) | 2.5 | 1.00 | 4.5 | fuzz |
| 5 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 4 (0/4) | 1 | 1.00 | 4.0 | symbolic |
| 6 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 4 (2/2) | 5 | 0.25 | 3.6 | fuzz |
| 7 | L05 | Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators. | 4 (0/4) | 2 | 0.75 | 3.6 | fuzz |
| 8 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 3 (1/2) | 2 | 1.00 | 3.5 | fuzz |
| 9 | X02 | Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs. | 4 (0/4) | 1.5 | 0.75 | 3.3 | fork-test |
| 10 | L03 | Liquidation seizes and pays exactly the amounts the rules specify (debt repaid, collateral seized, bonus), across all collateral types. | 3 (3/0) | 6 | 0.33 | 3.3 | symbolic |
| 11 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 3 (1/2) | 2 | 0.67 | 3.1 | fuzz |
| 12 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 3 (1/2) | 3 | 0.67 | 2.9 | fork-test |
| 13 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 3 (1/2) | 2 | 0.67 | 2.8 | manual-review |
| 14 | F01 | Fees charged equal the configured fee on every path, and are taken from the right party. | 5 (1/4) | 14 | 0.20 | 2.65 | symbolic |
| 15 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 4 (1/3) | 6.5 | 0.25 | 2.65 | fuzz |
| 16 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 3 (1/2) | 4 | 0.33 | 2.5 | manual-review |
| 17 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 3 (0/3) | 2 | 0.67 | 2.3 | fuzz |
| 18 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 3 (0/3) | 2 | 0.67 | 2.3 | manual-review |
| 19 | X03 | Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions). | 2 (0/2) | 1 | 1.00 | 2.0 | symbolic |
| 20 | S04 | Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check. | 2 (0/2) | 2 | 1.00 | 2.0 | fuzz |
| 21 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 2 (0/2) | 1.5 | 1.00 | 2.0 | fuzz |
| 22 | R06 | Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends. | 2 (2/0) | 11.5 | 0.50 | 1.95 | fuzz |
| 23 | L07 | Nobody else can push a healthy position into liquidation, and parameter changes don't liquidate positions that were healthy. | 2 (0/2) | 2.5 | 0.50 | 1.6 | fuzz |
| 24 | L08 | Minimum collateral/debt limits prevent dust positions that are uneconomical to liquidate, and cannot be bypassed. | 2 (0/2) | 4 | 0.50 | 1.6 | fuzz |
| 25 | O02 | Oracle prices are validated against aggregator min/max bounds and invalid values. | 2 (0/2) | 3.5 | 0.50 | 1.6 | fuzz |
| 26 | R05 | The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish. | 1 (1/0) | 3 | 1.00 | 1.5 | fuzz |
| 27 | R01 | Each reward or entitlement can be claimed or paid at most once. | 1 (1/0) | 3 | 1.00 | 1.5 | fuzz |
| 28 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 1 (1/0) | 2 | 1.00 | 1.5 | fuzz |
| 29 | X05 | Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494). | 2 (0/2) | 9.5 | 0.50 | 1.3 | fuzz |
| 30 | V01 | Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated. | 2 (0/2) | 4.5 | 0.00 | 1.2 | fuzz |
| 31 | X04 | Inline assembly and low-level code are free of known compiler bugs. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 32 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 33 | V02 | Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 34 | F05 | Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 35 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 36 | G10 | Return values of token transfers/approvals and low-level calls are checked. | 2 (0/2) | 15 | 0.00 | 0.9 | manual-review |
| 37 | S02 | Periodic emissions and reward budgets are computed and distributed exactly as specified, including every component. | 1 (1/0) | 8 | 0.00 | 0.9 | symbolic |
| 38 | R02 | A position or stake is credited for rewards only once, and reward checkpoints are correct when reward tokens are removed and re-added. | 1 (1/0) | 7 | 0.00 | 0.9 | fuzz |
| 39 | O03 | Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance). | 1 (1/0) | 4 | 0.00 | 0.9 | fork-test |
| 40 | L04 | Liquidating a liquidatable position is profitable for the liquidator. | 2 (1/1) | 38.5 | 0.00 | 0.75 | symbolic |
| 41 | S03 | Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests. | 1 (0/1) | 7 | 0.00 | 0.6 | manual-review |
| 42 | L01 | A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once. | 1 (0/1) | 6 | 0.00 | 0.6 | fuzz |
| 43 | A04 | A pool or vault keeps working after all users exit; leftover dust cannot brick future deposits. | 1 (0/1) | 4 | 0.00 | 0.6 | fuzz |
| 44 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 1 (0/1) | 11 | 0.00 | 0.3 | fuzz |

### 1. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 6 (High 0, Medium 6); median n_finders 2.0; crowd-miss 0.833
- **Tool hint:** fuzz
- **Root-cause variants seen:** constant stale threshold; future oracle timestamp underflow; heartbeat logic flawed; price not updated; sequencer check wrong; staleness window miscalibrated
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-02 (Medium, n_finders=1): Chainlink Oracles may return stale prices or may be unusable when aggregator roundId is less than 50 ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-02-wise-lending M-14 (Medium, n_finders=1): Current heartbeat implementation may lead to a prolonged DoS for Chainlink Oracles ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2023-12-initcapital M-11 (Medium, n_finders=2): API3 oracle timestamp can be set to future timestamp and block API3 Oracle usage to make code revert in underflow ([source](https://code4rena.com/reports/2023-12-initcapital))

### 2. [L06] Debt integrity
- **Promise:** Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable.
- **Invariant template:** `uint256 d0 = debt(user); action(); assert(debt(user) >= d0 - repaid);`
- **How it typically breaks:** Debt erased for free, mode changes disabling repayment, or borrowers escaping liquidation through side paths.
- **Findings:** 5 (High 1, Medium 4); median n_finders 1; crowd-miss 0.8
- **Tool hint:** fuzz
- **Root-cause variants seen:** debt erased for free; liquidation chaining; mode change blocks repayment; rebalance creates unliquidatable position; underwater borrower cannot compensate
- **Examples (fewest finders first):**
  - 2024-02-wise-lending H-02 (High, n_finders=1): User can erase their position debt for free ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-02-wise-lending M-09 (Medium, n_finders=1): Liquidating chaining can be achieved by liquidating token collateral with the highest collateralFactor ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2023-12-initcapital M-04 (Medium, n_finders=1): setPosMode should not allow changing the mode when the new mode’s canRepay status is disabled ([source](https://code4rena.com/reports/2023-12-initcapital))

### 3. [A03] Position-record integrity
- **Promise:** Moving, splitting, merging or memorialising a position keeps exactly one correct record of it (amount, index, deposit time).
- **Invariant template:** `uint256 before = totalRecordedPositions(); movePart(pos); assert(totalRecordedPositions() == before); assert(record(pos).depositTime == expected);`
- **How it typically breaks:** A partial move deletes the whole entry, copies a stale deposit time, or lets a position be counted twice.
- **Findings:** 4 (High 3, Medium 1); median n_finders 2.5; crowd-miss 0.75
- **Tool hint:** fuzz
- **Root-cause variants seen:** move into bankrupted bucket avoids loss; partial-move deletes full position entry; stale deposit time carried across move; underflow on move
- **Examples (fewest finders first):**
  - 2023-05-ajna H-02 (High, n_finders=2): PositionManager’s moveLiquidity can set wrong deposit time and permanently freeze LP funds moved ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2023-05-ajna M-14 (Medium, n_finders=2): PositionManager.moveLiquidity could revert due to underflow ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2023-05-ajna H-01 (High, n_finders=3): PositionManager’s moveLiquidity can freeze funds by removing destination index even when the move was partial ([source](https://code4rena.com/reports/2023-05-ajna))

### 4. [L02] Liquidation liveness
- **Promise:** Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation.
- **Invariant template:** `makeUnhealthy(user); assert(canLiquidate(user));`
- **How it typically breaks:** Dust repayments or 1-wei liquidations front-run the liquidator, blacklisted recipients, sole-borrower edge cases, or minimum deposits delay liquidation.
- **Findings:** 4 (High 1, Medium 3); median n_finders 2.5; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** 1-share repay griefs liquidation; 1-wei liquidation front-run; blacklist blocks liquidation; wrong share math blocks liquidation
- **Examples (fewest finders first):**
  - 2023-12-initcapital H-01 (High, n_finders=1): Liquidations can be prevented by frontrunning and liquidating 1 debt (or more) due to wrong assumption in POS_MANAGER ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-08-sentiment-v2 M-12 (Medium, n_finders=2): Liquidations will revert if a position has been blacklisted for USDC ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))
  - 2024-02-wise-lending M-08 (Medium, n_finders=3): Borrowers can DoS liquidations by repaying as little as 1 share. ([source](https://code4rena.com/reports/2024-02-wise-lending))

### 5. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 4 (High 0, Medium 4); median n_finders 1.0; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** divide before multiply; fee lost to precision on low decimals; precision loss in fee calc
- **Examples (fewest finders first):**
  - 2023-05-ajna M-03 (Medium, n_finders=1): _updateBucketExchangeRateAndCalculateRewards reward calculation accuracy loss ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2024-02-wise-lending M-15 (Medium, n_finders=1): Precision loss in the calculation of the fee amounts and fee shares inside the _preparePool function of the MainHelper contract ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-18 (Medium, n_finders=1): Protocol's interestFees + Interest in a pool can be lost because of precision loss when using low-decimal assets like USDT/USDC. ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 6. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 4 (High 2, Medium 2); median n_finders 5.0; crowd-miss 0.25
- **Tool hint:** fuzz
- **Root-cause variants seen:** bad debt breaks fee distribution; deposit not forwarded; repay ignores actual debt shares; stale asset list
- **Examples (fewest finders first):**
  - 2023-12-initcapital H-03 (High, n_finders=1): _handleRepay of MoneyMarketHook does not consider the actual debt shares of the posId inside the position manager and could lead to a user’s tokens getting stuck inside the hook ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-02-wise-lending H-03 (High, n_finders=4): Incorrect bad debt accounting can lead to a state where the claimFeesBeneficial function is permanently bricked and no new incentives can be distributed, potentially locking pending and future protocol fees in the FeeManager contract ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-08 (Medium, n_finders=6): `SuperPool` fails to correctly deposit into pools ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 7. [L05] Bad-debt handling
- **Promise:** Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators.
- **Invariant template:** `assert(protocolBadDebt == 0 || socialisedProportionally); `
- **How it typically breaks:** Challenge rewards drain reserves, queue order skews losses, residual bad debt unhandled, or unliquidatable positions.
- **Findings:** 4 (High 0, Medium 4); median n_finders 2.0; crowd-miss 0.75
- **Tool hint:** fuzz
- **Root-cause variants seen:** bad debt hits first depositor; isolated risk broken; queue order skews bad-debt losses; residual bad debt unhandled
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-10 (Medium, n_finders=2): Lack of way to handle not fully repaid bad debt after liquidation after the lending pool share or WLP are fully seized ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-08-sentiment-v2 M-16 (Medium, n_finders=2): Liquidators may repay a position's debt to pools that are within their risk tolerance, breaking the concept of isolated risk in base pools ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))
  - 2024-08-sentiment-v2 M-20 (Medium, n_finders=2): Attacker can inflict losses to other Superpool user's during a bad debt liquidation depending on the deposit/withdraw queue order ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 8. [A02] Share-price / inflation
- **Promise:** No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for.
- **Invariant template:** `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`
- **How it typically breaks:** Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** first-deposit rounding; inflation via rewards compounding; interest routed to dead address
- **Examples (fewest finders first):**
  - 2024-08-sentiment-v2 M-19 (Medium, n_finders=1): Attacker Can Manipulate Interest Distribution by Exploiting Asset Transfers and Fee Accrual Mechanism ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))
  - 2024-02-wise-lending M-03 (Medium, n_finders=2): First depositor inflation attack in PendlePowerFarmToken ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 H-03 (High, n_finders=3): rounding error due to internal accounting and can steal some portion of the first depositors funds ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 9. [X02] External integration
- **Promise:** Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs.
- **Invariant template:** `integrate(); assert(success && result matches spec);`
- **How it typically breaks:** Obsolete staking assumptions, wrong router methods, chain-specific differences, assumed 1:1 pegs.
- **Findings:** 4 (High 0, Medium 4); median n_finders 1.5; crowd-miss 0.75
- **Tool hint:** fork-test
- **Root-cause variants seen:** EIP-4494 non-compliance; design: delegate reward fairness; integration incompatibility; wrong liquidity source
- **Examples (fewest finders first):**
  - 2023-05-ajna M-13 (Medium, n_finders=1): PositionManager & PermitERC721 Failure to comply with the EIP-4494 ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2024-02-wise-lending M-11 (Medium, n_finders=1): PendlePowerManager is incompatible with PendleRouterV3 ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2023-05-ajna M-02 (Medium, n_finders=2): Delegate rewards system is unfair to delegates with less tokens and reduces decentralization ([source](https://code4rena.com/reports/2023-05-ajna))

### 10. [L03] Liquidation amounts
- **Promise:** Liquidation seizes and pays exactly the amounts the rules specify (debt repaid, collateral seized, bonus), across all collateral types.
- **Invariant template:** `liquidate(user); assert(collateralSeized <= debtRepaid * (1 + bonus)); assert(allCollateralTypesMoved);`
- **How it typically breaks:** Max-uint repayment seizes extra, wrong units, or one collateral type not moved.
- **Findings:** 3 (High 3, Medium 0); median n_finders 6; crowd-miss 0.333
- **Tool hint:** symbolic
- **Root-cause variants seen:** collateral remainder cap wrong; liquidation price wrong for private collateral; max-uint repay seizes extra
- **Examples (fewest finders first):**
  - 2024-02-wise-lending H-04 (High, n_finders=1): Liquidators can pay less than required to completely liquidate the private collateral balance of an uncollateralized position ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 H-02 (High, n_finders=6): User's can seize more assets during liquidation by using type(uint).max ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))
  - 2024-06-size H-03 (High, n_finders=9): The collateral remainder cap is incorrectly calculated during liquidation ([source](https://code4rena.com/reports/2024-06-size))

### 11. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** collateral removed by others; forced sale via compensate; hook drains native balance
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-07 (Medium, n_finders=1): Malicious user can steal native tokens of MoneyMarketHook caller ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2023-12-initcapital H-02 (High, n_finders=2): wLp tokens could be stolen ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-06-size M-07 (Medium, n_finders=6): Credit can be sold forcibly as forSale setting can be ignored via Compensate ([source](https://code4rena.com/reports/2024-06-size))

### 12. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 3 (High 1, Medium 2); median n_finders 3; crowd-miss 0.667
- **Tool hint:** fork-test
- **Root-cause variants seen:** front-run reward update; repay/liquidate race overpayment; share-denominated args stale
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-01 (Medium, n_finders=1): repay(), liquidate() and liquidateWLp() receive shares as argument, which may revert if from approval to tx settled blocks have passed ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2023-05-ajna M-04 (Medium, n_finders=3): Potential unfair distribution of Rewards due to MEV in updateBucketExchangeRatesAndClaim ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2024-06-size H-02 (High, n_finders=4): Risk of overpayment due to race condition between repay and liquidateWithReplacement transactions ([source](https://code4rena.com/reports/2024-06-size))

### 13. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 0.667
- **Tool hint:** manual-review
- **Root-cause variants seen:** flag ignored; multicall broken; wrong key used in mapping
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-03 (Medium, n_finders=1): When the returnNative parameter is set to true in the _params provided to MoneyMarketHook.execute , it is not handled properly and could disrupt user expectations ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-02-wise-lending H-05 (High, n_finders=2): Wrong use of nftID to check if a PowerFarm position is an Aave position ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-06-size M-01 (Medium, n_finders=32): Multicall does not work as intended ([source](https://code4rena.com/reports/2024-06-size))

### 14. [F01] Fee correctness
- **Promise:** Fees charged equal the configured fee on every path, and are taken from the right party.
- **Invariant template:** `uint256 f0 = feeBalance(); trade(x); assert(feeBalance() - f0 == expectedFee(x, configuredFee));`
- **How it typically breaks:** Fees skipped on some paths (new positions, replacement), double-charged, or taken from the wrong address.
- **Findings:** 5 (High 1, Medium 4); median n_finders 14; crowd-miss 0.2
- **Tool hint:** symbolic
- **Root-cause variants seen:** fee not deducted in returned cash; fee skipped for new position; fee under-collected; swap fee skipped; unexpected fragmentation fee
- **Examples (fewest finders first):**
  - 2024-06-size M-05 (Medium, n_finders=2): Users may incur an unexpected fragmentation fee in the compensate() call ([source](https://code4rena.com/reports/2024-06-size))
  - 2024-06-size M-12 (Medium, n_finders=10): executeBuyCreditMarket returns the wrong amount of cash and overestimates the amount that needs to be checked in the variable pool ([source](https://code4rena.com/reports/2024-06-size))
  - 2024-06-size M-11 (Medium, n_finders=14): LiquidateWithReplacement does not charge swap fees on the borrower ([source](https://code4rena.com/reports/2024-06-size))

### 15. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 4 (High 1, Medium 3); median n_finders 6.5; crowd-miss 0.25
- **Tool hint:** fuzz
- **Root-cause variants seen:** CREATE address front-run; front-run blocks proposal creation; sandwich drains borrowed liquidity; third party attaches dust positions
- **Examples (fewest finders first):**
  - 2023-05-ajna M-09 (Medium, n_finders=2): Adversary can prevent the creation of any extraordinary funding proposal by frontrunning proposeExtraordinary() ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2024-06-size M-08 (Medium, n_finders=6): Sandwich attack on loan fulfillment will temporarily prevent users from accessing their borrowed funds ([source](https://code4rena.com/reports/2024-06-size))
  - 2024-08-sentiment-v2 M-03 (Medium, n_finders=7): Griefer can DOS the `SuperPool` creation and make it very expensive for other users ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 16. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 3 (High 1, Medium 2); median n_finders 4; crowd-miss 0.333
- **Tool hint:** manual-review
- **Root-cause variants seen:** for-sale flag not checked; pool parameter not validated; whitelist not checked
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-06 (Medium, n_finders=2): setPosMode function doesn’t check if wLp is whitelisted ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2023-05-ajna H-11 (High, n_finders=4): RewardsManager fails to validate pool_ when updating exchange rates allowing rewards to be drained ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2024-06-size M-06 (Medium, n_finders=4): Neither sellCreditMarket() nor compensate() checks whether the credit position to be sold is allowed for sale ([source](https://code4rena.com/reports/2024-06-size))

### 17. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 3 (High 0, Medium 3); median n_finders 2; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** minimum trade blocked; price growth check skipped; share calc reverts
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-12 (Medium, n_finders=2): PendlePowerFarmToken:: totalLpAssetsToDistribute may lead to temporary DOS due to price growth check being skipped during deposit ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-02-wise-lending M-17 (Medium, n_finders=2): User’s attempt to deposit & withdraw reverts due to the calculation style inside _calculateShares() ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-06-size M-02 (Medium, n_finders=25): Users can not to buy/sell minimum credit allowed due to exactAmountIn condition ([source](https://code4rena.com/reports/2024-06-size))

### 18. [G06] Pause / restriction enforcement
- **Promise:** Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds.
- **Invariant template:** `pause(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals.
- **Findings:** 3 (High 0, Medium 3); median n_finders 2; crowd-miss 0.667
- **Tool hint:** manual-review
- **Root-cause variants seen:** donation bypasses collateral whitelist; pause bypass; pause not checked
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-05 (Medium, n_finders=1): collateralizeWLp can be bypassed even when collateralization is paused ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2023-12-initcapital M-12 (Medium, n_finders=2): Admin configuration isAllowedForCollateral(mode, pool) can be bypassed by donating asset to the pool directly and then trigger sync cash via flashloan ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-08-sentiment-v2 M-10 (Medium, n_finders=28): None of the functions in SuperPool checks pause state ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 19. [X03] Arithmetic safety
- **Promise:** Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions).
- **Invariant template:** `use extreme values; assert(no revert from overflow && result correct);`
- **How it typically breaks:** Silent overflow in reserves, underflow locking deposits, unsafe uint128 casts, compiler bugs.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.0; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** share inflation overflow; unsafe downcast
- **Examples (fewest finders first):**
  - 2023-05-ajna M-10 (Medium, n_finders=1): Unsafe casting from uint256 to uint128 in RewardsManager ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2024-08-sentiment-v2 M-09 (Medium, n_finders=1): Super Pool shares can be inflated by bad debt leading to overflows ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 20. [S04] Accrue before change
- **Promise:** Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check.
- **Invariant template:** `accrue(); changeParam(); // ghost: assert(pendingBefore == settledBeforeChange)`
- **How it typically breaks:** Fee or IRM parameter changes, or liquidation checks, happen before pending amounts are updated.
- **Findings:** 2 (High 0, Medium 2); median n_finders 2.0; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** fee change without state update; interest accrues while repay disabled
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-10 (Medium, n_finders=1): Lack of update when modifying pool fee ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2023-12-initcapital M-08 (Medium, n_finders=3): TRST-M-8 from previous audit still present ([source](https://code4rena.com/reports/2023-12-initcapital))

### 21. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** no slippage on withdrawal; user slippage bound exceeded
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-16 (Medium, n_finders=1): A user can lose more value than he specifies in the spread when he enters a PowerFarm ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-15 (Medium, n_finders=2): Lack of slippage protection during withdrawal in SuperPool and Pool contracts. ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 22. [R06] No stranded entitlements
- **Promise:** Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends.
- **Invariant template:** `uint256 e = earned(user); trigger(killGauge | merge | emergencyWithdraw | underfund); assert(claimable(user) >= e);`
- **How it typically breaks:** Killing a gauge zeroes unclaimed rewards, merging lock NFTs drops rewards, or claims are capped by an underfunded balance.
- **Findings:** 2 (High 2, Medium 0); median n_finders 11.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** claim capped by underfunded balance loses entitlement; rewards lost on bucket bankruptcy
- **Examples (fewest finders first):**
  - 2023-05-ajna H-06 (High, n_finders=1): The lender could possibly lose unclaimed rewards in case a bucket goes bankrupt ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2023-05-ajna H-08 (High, n_finders=22): Claiming accumulated rewards while the contract is underfunded can lead to a loss of rewards ([source](https://code4rena.com/reports/2023-05-ajna))

### 23. [L07] No forced liquidation
- **Promise:** Nobody else can push a healthy position into liquidation, and parameter changes don't liquidate positions that were healthy.
- **Invariant template:** `assert(healthFactor(victim)) ; thirdPartyAction(); assert(healthFactor(victim) >= before);`
- **How it typically breaks:** Third parties alter a position's collateral/debt, or collateral-requirement changes liquidate healthy positions.
- **Findings:** 2 (High 0, Medium 2); median n_finders 2.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** third party forces unhealthy position; withdraw during liquidation
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-04 (Medium, n_finders=1): Withdrawing uncollateralized deposits is possible even though the position is in liquidation mode ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-13 (Medium, n_finders=4): Exploiter can force user into unhealthy condition and liquidate him ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 24. [L08] Dust positions
- **Promise:** Minimum collateral/debt limits prevent dust positions that are uneconomical to liquidate, and cannot be bypassed.
- **Invariant template:** `openPosition(dust); assert(reverted || liquidationProfitable(dust));`
- **How it typically breaks:** Minimum checks bypassed or set too low.
- **Findings:** 2 (High 0, Medium 2); median n_finders 4.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** dust borrows create bad debt; dust debt limits
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-05 (Medium, n_finders=2): The protocol allows borrowing small positions that can create bad debt ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-22 (Medium, n_finders=6): Setting `minDebt` and `minBorrow` to low values can cause protocol to accrue bad debt ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 25. [O02] Oracle bounds
- **Promise:** Oracle prices are validated against aggregator min/max bounds and invalid values.
- **Invariant template:** `setOraclePrice(minAnswer); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** No minAnswer/maxAnswer check, off-by-one, negative or empty prices.
- **Findings:** 2 (High 0, Medium 2); median n_finders 3.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** minAnswer/maxAnswer unchecked; off-by-one in min/max check
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-06 (Medium, n_finders=1): Off-by-one bug prevents the _compareMinMax() from detecting Chainlink aggregators’ circuit-breaking events ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-21 (Medium, n_finders=6): `ChainlinkOracle` doesn't validate for minAnswer/maxAnswer ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 26. [R05] Reward conservation
- **Promise:** The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish.
- **Invariant template:** `assert(sumClaimed(period) <= rewardsFunded(period)); assert(earned(user) is non-decreasing unless claimed);`
- **How it typically breaks:** Frequent reward-state updates, period stretching by outsiders, or remainders underflow.
- **Findings:** 1 (High 1, Medium 0); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** reward remainder underflow
- **Examples (fewest finders first):**
  - 2023-05-ajna H-05 (High, n_finders=3): Incorrect calculation of the remaining updatedRewards leads to possible underflow error ([source](https://code4rena.com/reports/2023-05-ajna))

### 27. [R01] Claim-once
- **Promise:** Each reward or entitlement can be claimed or paid at most once.
- **Invariant template:** `claim(user, epoch); uint256 b = token.balanceOf(user); claim(user, epoch); assert(token.balanceOf(user) == b);`
- **How it typically breaks:** Missing already-claimed flag, resettable vesting plans, or proofs not bound to a slot.
- **Findings:** 1 (High 1, Medium 0); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** missing already-claimed check
- **Examples (fewest finders first):**
  - 2023-05-ajna H-10 (High, n_finders=3): missing isEpochClaimed validation ([source](https://code4rena.com/reports/2023-05-ajna))

### 28. [G07] Reentrancy
- **Promise:** External calls and token callbacks cannot reenter to break state or guards.
- **Invariant template:** `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`
- **How it typically breaks:** Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts.
- **Findings:** 1 (High 1, Medium 0); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** reentrancy guard bypass via receive
- **Examples (fewest finders first):**
  - 2024-02-wise-lending H-01 (High, n_finders=2): Exploitation of the receive Function to Steal Funds ([source](https://code4rena.com/reports/2024-02-wise-lending))

### 29. [X05] Standard compliance
- **Promise:** Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494).
- **Invariant template:** `run ERC-4626 property tests;`
- **How it typically breaks:** Preview/max functions wrong, metadata non-compliance, decimals misreported.
- **Findings:** 2 (High 0, Medium 2); median n_finders 9.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** ERC4626 non-compliance; decimals offset misreport
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-02 (Medium, n_finders=1): Decimals of LendingPool don’t take into account the offset introduced by VIRTUAL_SHARES ([source](https://code4rena.com/reports/2023-12-initcapital))
  - 2024-08-sentiment-v2 M-05 (Medium, n_finders=18): The `SuperPool` vault is not strictly ERC4626 compliant as it should be ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 30. [V01] Vote integrity
- **Promise:** Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated.
- **Invariant template:** `vote(user); try vote(user) { } catch {}; assert(tally == sum of unique voting power);`
- **How it typically breaks:** Repeated voting, reuse of voting tokens, wrong approvals counted, or supply burns lowering thresholds.
- **Findings:** 2 (High 0, Medium 2); median n_finders 4.5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** governance attack on proposal caps; supply burn lowers threshold
- **Examples (fewest finders first):**
  - 2023-05-ajna M-08 (Medium, n_finders=4): The voting thresholds in Ajna’s Extraordinary Funding Mechanism can be manipulated to execute proposals below the expected threshold ([source](https://code4rena.com/reports/2023-05-ajna))
  - 2023-05-ajna M-12 (Medium, n_finders=5): Governance attack on Extraordinary Proposals ([source](https://code4rena.com/reports/2023-05-ajna))

### 31. [X04] Compiler / low-level
- **Promise:** Inline assembly and low-level code are free of known compiler bugs.
- **Invariant template:** `compile with fixed compiler; assert(behaviour correct);`
- **How it typically breaks:** Optimizer bugs in assembly.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** compiler optimizer bug
- **Examples (fewest finders first):**
  - 2023-05-ajna M-06 (Medium, n_finders=1): An Optimizer Bug in PositionManager.getPositionIndexesFiltered ([source](https://code4rena.com/reports/2023-05-ajna))

### 32. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** boundary block condition off
- **Examples (fewest finders first):**
  - 2023-05-ajna M-07 (Medium, n_finders=3): Calling StandardFunding.screeningVote function and ExtraordinaryFunding.voteExtraordinary function when block.number equals respective start block and when block.number is bigger than respective start block can result in different available votes for same voter ([source](https://code4rena.com/reports/2023-05-ajna))

### 33. [V02] Voting-power accounting
- **Promise:** Recorded voting power and its decay/checkpoints match the user's actual lock and delegation state.
- **Invariant template:** `assert(votingPower(user, t) == expectedDecay(lock(user), t));`
- **How it typically breaks:** Stale checkpoints, voting ignoring lock end, delegated votes locked after expiry, removed gauges losing power.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** ineligible voter dilutes rewards
- **Examples (fewest finders first):**
  - 2023-05-ajna M-11 (Medium, n_finders=1): StandardFunding.fundingVote should not allow users who didn’t vote in screening stage to vote ([source](https://code4rena.com/reports/2023-05-ajna))

### 34. [F05] Economic design
- **Promise:** Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended.
- **Invariant template:** `uint256 v0 = attackerValue(); sequence(); assert(attackerValue() <= v0 + tol);`
- **How it typically breaks:** Bond discounts drain reserves, large exercises get excess discounts, or setup allows instant arbitrage.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** assumes 1:1 peg
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-01 (Medium, n_finders=1): Exiting a farm on mainnet assumes a peg of 1:1 when swapping stETH for ETH ([source](https://code4rena.com/reports/2024-02-wise-lending))

### 35. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** blacklisted token blocks withdrawal
- **Examples (fewest finders first):**
  - 2023-12-initcapital M-09 (Medium, n_finders=3): If wLP is blacklisted, then user will not be able to withdraw it ([source](https://code4rena.com/reports/2023-12-initcapital))

### 36. [G10] Return-value checks
- **Promise:** Return values of token transfers/approvals and low-level calls are checked.
- **Invariant template:** `useTokenReturningFalse(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Unchecked transfer/approve results treat failures as success.
- **Findings:** 2 (High 0, Medium 2); median n_finders 15.0; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** unchecked ERC20 return; unsafe approve
- **Examples (fewest finders first):**
  - 2024-02-wise-lending M-07 (Medium, n_finders=8): Unchecked return value bug on TransferHelper::_safeTransferFrom() ([source](https://code4rena.com/reports/2024-02-wise-lending))
  - 2024-08-sentiment-v2 M-01 (Medium, n_finders=22): Super pool uses `ERC20.approve` instead of safe approvals, causing it to always revert on some ERC20s ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 37. [S02] Emission accounting
- **Promise:** Periodic emissions and reward budgets are computed and distributed exactly as specified, including every component.
- **Invariant template:** `assert(distributed(period) + remainder(period) == emission(period));`
- **How it typically breaks:** Wrong call order, wrong period calculation, or an omitted reward component.
- **Findings:** 1 (High 1, Medium 0); median n_finders 8; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** reward component omitted from budget cap
- **Examples (fewest finders first):**
  - 2023-05-ajna H-04 (High, n_finders=8): Delegation rewards are not counted toward granting fund ([source](https://code4rena.com/reports/2023-05-ajna))

### 38. [R02] No double counting
- **Promise:** A position or stake is credited for rewards only once, and reward checkpoints are correct when reward tokens are removed and re-added.
- **Invariant template:** `uint256 r1 = earned(user); memorialise(user); assert(earned(user) == r1);`
- **How it typically breaks:** Repeated memorialise calls or re-added reward tokens reuse stale checkpoints and inflate rewards.
- **Findings:** 1 (High 1, Medium 0); median n_finders 7; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** repeated memorialize double counts position
- **Examples (fewest finders first):**
  - 2023-05-ajna H-07 (High, n_finders=7): User can exponentially increase the value of their position through the memorializePositions function ([source](https://code4rena.com/reports/2023-05-ajna))

### 39. [O03] Oracle manipulation resistance
- **Promise:** Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance).
- **Invariant template:** `uint256 p0 = price(); manipulateSpot(); assert(price() within tolerance of p0);`
- **How it typically breaks:** Spot price or slot0 used, oracle observations rewound, or LP-derived prices manipulated.
- **Findings:** 1 (High 1, Medium 0); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** oracle observations rewound
- **Examples (fewest finders first):**
  - 2024-08-sentiment-v2 H-01 (High, n_finders=4): Red Stone Oracle Can Time Travel ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 40. [L04] Liquidator incentive
- **Promise:** Liquidating a liquidatable position is profitable for the liquidator.
- **Invariant template:** `uint256 p0 = liquidatorValue(); liquidate(user); assert(liquidatorValue() > p0);`
- **How it typically breaks:** Liquidation fee or profit mis-calculated, so positions are never liquidated.
- **Findings:** 2 (High 1, Medium 1); median n_finders 38.5; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** liquidation fee miscalc; liquidator profit miscalculated
- **Examples (fewest finders first):**
  - 2024-08-sentiment-v2 M-02 (Medium, n_finders=16): Liquidation fee is incorrectly calculated, leading to unprofitable liquidations ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))
  - 2024-06-size H-04 (High, n_finders=61): Users won’t liquidate positions because the logic used to calculate the liquidator’s profit is incorrect ([source](https://code4rena.com/reports/2024-06-size))

### 41. [S03] Keeper / incentive alignment
- **Promise:** Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests.
- **Invariant template:** `performUpkeep(); assert(allRequiredStepsExecuted); assert(keeperReward <= gasSpent * maxRate);`
- **How it typically breaks:** Keepers skip steps, fail requests to collect fees, or are under-compensated.
- **Findings:** 1 (High 0, Medium 1); median n_finders 7; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** dust vote captures unallocated budget
- **Examples (fewest finders first):**
  - 2023-05-ajna M-01 (Medium, n_finders=7): It is possible to steal the unallocated part of every delegation period budget ([source](https://code4rena.com/reports/2023-05-ajna))

### 42. [L01] Solvency on borrow
- **Promise:** A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once.
- **Invariant template:** `borrow(user, x); assert(healthFactor(user) >= MIN_HF); assert(countedCollateral(user) == realCollateral(user));`
- **How it typically breaks:** Missing health checks, double-counted collateral via licensing, or collateral value inflated by manipulating LP value.
- **Findings:** 1 (High 0, Medium 1); median n_finders 6; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** LTV too close to oracle deviation
- **Examples (fewest finders first):**
  - 2024-08-sentiment-v2 M-04 (Medium, n_finders=6): LTV of 98% would be extremely dangerous ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 43. [A04] Empty-pool liveness
- **Promise:** A pool or vault keeps working after all users exit; leftover dust cannot brick future deposits.
- **Invariant template:** `withdrawAll(); assert(canDeposit(newUser));`
- **How it typically breaks:** Rounding leaves assets > 0 while shares == 0, so the next deposit divides by zero or mints nothing.
- **Findings:** 1 (High 0, Medium 1); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** assets>0 with zero shares bricks deposits
- **Examples (fewest finders first):**
  - 2024-08-sentiment-v2 M-17 (Medium, n_finders=4): Base pools can get bricked if depositors pull out ([source](https://github.com/sherlock-audit/2024-08-sentiment-v2-judging/blob/main/README.md))

### 44. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 1 (High 0, Medium 1); median n_finders 11; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** withdraw wrong token path
- **Examples (fewest finders first):**
  - 2024-06-size M-10 (Medium, n_finders=11): withdraw() users may can’t withdraw underlyingBorrowToken properly ([source](https://code4rena.com/reports/2024-06-size))


## liquid staking/restaking  (40 findings, 21 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | L09 | Misbehaving operators/strategies can be slashed within the allowed window, and slashing doesn't lock honest users' funds. | 8 (3/5) | 3.5 | 0.50 | 7.5 | manual-review |
| 2 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 3 (2/1) | 3 | 0.67 | 3.4 | fuzz |
| 3 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 4 (1/3) | 7 | 0.25 | 3.1 | fuzz |
| 4 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 3 (0/3) | 2 | 0.67 | 2.6 | fuzz |
| 5 | B01 | Each cross-chain message, transaction or withdrawal is processed at most once. | 1 (1/0) | 3 | 1.00 | 1.5 | fuzz |
| 6 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 1 (1/0) | 1 | 1.00 | 1.5 | symbolic |
| 7 | A05 | The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1. | 2 (2/0) | 23 | 0.00 | 1.35 | fuzz |
| 8 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 2 (1/1) | 10.5 | 0.00 | 1.2 | fuzz |
| 9 | O03 | Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance). | 2 (1/1) | 12 | 0.00 | 1.05 | fork-test |
| 10 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 1 (0/1) | 2 | 1.00 | 1.0 | fuzz |
| 11 | F05 | Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended. | 1 (0/1) | 2 | 1.00 | 1.0 | manual-review |
| 12 | O04 | The price used is for the correct asset, route and decimals. | 1 (0/1) | 2 | 1.00 | 1.0 | manual-review |
| 13 | A06 | Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own. | 2 (2/0) | 46 | 0.00 | 0.9 | manual-review |
| 14 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 1 (1/0) | 7 | 0.00 | 0.9 | fuzz |
| 15 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 2 (0/2) | 23.5 | 0.00 | 0.6 | fuzz |
| 16 | B05 | Cross-chain message status reflects the real outcome on the destination, and failures trigger refunds. | 1 (0/1) | 8 | 0.00 | 0.6 | manual-review |
| 17 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 1 (1/0) | 41 | 0.00 | 0.45 | fork-test |
| 18 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 1 (1/0) | 53 | 0.00 | 0.45 | fuzz |
| 19 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 1 (0/1) | 25 | 0.00 | 0.3 | manual-review |
| 20 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 1 (0/1) | 47 | 0.00 | 0.3 | fuzz |
| 21 | S04 | Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check. | 1 (0/1) | 23 | 0.00 | 0.3 | fuzz |

### 1. [L09] Slashing enforceability
- **Promise:** Misbehaving operators/strategies can be slashed within the allowed window, and slashing doesn't lock honest users' funds.
- **Invariant template:** `misbehave(operator); slash(operator); assert(slashed); assert(honestUserCanWithdraw);`
- **How it typically breaks:** Misplaced loop increments, unslashable vaults, window timing, or slashing locking ETH.
- **Findings:** 8 (High 3, Medium 5); median n_finders 3.5; crowd-miss 0.5
- **Tool hint:** manual-review
- **Root-cause variants seen:** delayed slashing; handler change DoS slashing; over-committed staker bypass; silently unslashable vault; slash unregistered operators; slashing always fails; slashing bypass via increment; slashing window timing
- **Examples (fewest finders first):**
  - 2024-07-karak M-05 (Medium, n_finders=1): Slashings will always fail in some cases ([source](https://code4rena.com/reports/2024-07-karak))
  - 2024-07-karak M-01 (Medium, n_finders=2): Changing the slashingHandler for NativeVaults will DoS slashing ([source](https://code4rena.com/reports/2024-07-karak))
  - 2024-07-karak H-04 (High, n_finders=3): Violation of Invariant Allowing DSSs to Slash Unregistered Operators ([source](https://code4rena.com/reports/2024-07-karak))

### 2. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 3 (High 2, Medium 1); median n_finders 3; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** contract recipient locks withdrawal; deposit revert blocks withdrawal; rebasing token insolvency
- **Examples (fewest finders first):**
  - 2024-04-renzo M-01 (Medium, n_finders=2): Withdrawals can fail due to deposits reverting in completeQueuedWithdrawal() ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2024-04-renzo H-01 (High, n_finders=3): Withdrawals can be locked forever if recipient is a contract ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2024-04-renzo H-05 (High, n_finders=7): Withdrawals of rebasing tokens can lead to insolvency and unfair distribution of protocol reserves ([source](https://code4rena.com/reports/2024-04-renzo))

### 3. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 4 (High 1, Medium 3); median n_finders 7.0; crowd-miss 0.25
- **Tool hint:** fuzz
- **Root-cause variants seen:** TVL calc gas; buffer full DoS; malicious strategy DoS withdrawals; snapshot permanent DoS
- **Examples (fewest finders first):**
  - 2024-07-karak M-02 (Medium, n_finders=1): A snapshot may face a permanent DoS if both a slashing event occurs in the NativeVault and the staker’s validator is penalized ([source](https://code4rena.com/reports/2024-07-karak))
  - 2024-04-renzo M-05 (Medium, n_finders=5): calculateTVL may run out of gas for modest number of operators and tokens breaking deposits, withdrawals, and trades ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2023-04-eigenlayer M-02 (Medium, n_finders=9): A malicious strategy can permanently DoS all currently pending withdrawals that contain it ([source](https://code4rena.com/reports/2023-04-eigenlayer))

### 4. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 3 (High 0, Medium 3); median n_finders 2; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** fixed heartbeat too stale; oracle price not stored; price update broken
- **Examples (fewest finders first):**
  - 2024-04-renzo M-04 (Medium, n_finders=1): Price updating mechanism can break ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2024-04-renzo M-11 (Medium, n_finders=2): Fetched price from the oracle is not stored in xRenzoDeposit ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2024-04-renzo M-03 (Medium, n_finders=4): Fixed hearbeat used for price validation is too stale for some tokens ([source](https://code4rena.com/reports/2024-04-renzo))

### 5. [B01] Cross-chain replay protection
- **Promise:** Each cross-chain message, transaction or withdrawal is processed at most once.
- **Invariant template:** `process(msg); try process(msg) { assert(false); } catch {}`
- **How it typically breaks:** Processed messages resubmitted, duplicate validator signatures counted, executed txs re-added, or confirmation races.
- **Findings:** 1 (High 1, Medium 0); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** withdrawal proof not bound
- **Examples (fewest finders first):**
  - 2023-04-eigenlayer H-01 (High, n_finders=3): Slot and block number proofs not required for verification of withdrawal (multiple withdrawals possible) ([source](https://code4rena.com/reports/2023-04-eigenlayer))

### 6. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 1 (High 1, Medium 0); median n_finders 1; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** rounding DoS snapshots
- **Examples (fewest finders first):**
  - 2024-07-karak H-03 (High, n_finders=1): A DoS on snapshots due to a rounding error in calculations ([source](https://code4rena.com/reports/2024-07-karak))

### 7. [A05] Exchange-rate / backing monotonicity
- **Promise:** The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1.
- **Invariant template:** `uint256 r0 = exchangeRate(); accrueYield(); assert(exchangeRate() >= r0); assert(backing >= totalClaims);`
- **How it typically breaks:** Rate capped or computed with wrong units, free swaps, or backing drained by discounts.
- **Findings:** 2 (High 2, Medium 0); median n_finders 23.0; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** mints less than intended; wrapper not 1:1
- **Examples (fewest finders first):**
  - 2024-04-renzo H-06 (High, n_finders=9): The amount of xezETH in circulation will not represent the amount of ezETH tokens 1:1 ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2023-11-kelp H-02 (High, n_finders=37): Protocol mints less rsETH on deposit than intended ([source](https://code4rena.com/reports/2023-11-kelp))

### 8. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 2 (High 1, Medium 1); median n_finders 10.5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** pending withdrawals block removal; slashing locks ETH
- **Examples (fewest finders first):**
  - 2024-07-karak H-01 (High, n_finders=5): Slashing NativeVault will lead to locked ETH for the users ([source](https://code4rena.com/reports/2024-07-karak))
  - 2024-04-renzo M-13 (Medium, n_finders=16): Pending withdrawals prevent safe removal of collateral assets ([source](https://code4rena.com/reports/2024-04-renzo))

### 9. [O03] Oracle manipulation resistance
- **Promise:** Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance).
- **Invariant template:** `uint256 p0 = price(); manipulateSpot(); assert(price() within tolerance of p0);`
- **How it typically breaks:** Spot price or slot0 used, oracle observations rewound, or LP-derived prices manipulated.
- **Findings:** 2 (High 1, Medium 1); median n_finders 12.0; crowd-miss 0.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** oracle discrepancy arbitrage; two-way arbitrage via feed
- **Examples (fewest finders first):**
  - 2024-04-renzo M-14 (Medium, n_finders=9): stETH/ETH feed being used opens up to 2 way deposit<->withdrawal arbitrage ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2023-11-kelp H-01 (High, n_finders=15): Possible arbitrage from Chainlink price discrepancy ([source](https://code4rena.com/reports/2023-11-kelp))

### 10. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 1 (High 0, Medium 1); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** timestamp dependency
- **Examples (fewest finders first):**
  - 2024-04-renzo M-06 (Medium, n_finders=2): L1::xRenzoBridge and L2::xRenzoBridge uses the block.timestamp as dependency, which can cause issues ([source](https://code4rena.com/reports/2024-04-renzo))

### 11. [F05] Economic design
- **Promise:** Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended.
- **Invariant template:** `uint256 v0 = attackerValue(); sequence(); assert(attackerValue() <= v0 + tol);`
- **How it typically breaks:** Bond discounts drain reserves, large exercises get excess discounts, or setup allows instant arbitrage.
- **Findings:** 1 (High 0, Medium 1); median n_finders 2; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** arbitrage in deposit contract
- **Examples (fewest finders first):**
  - 2024-04-renzo M-10 (Medium, n_finders=2): Potential arbitrage opportunity in the xRenzoDeposit L2 contract ([source](https://code4rena.com/reports/2024-04-renzo))

### 12. [O04] Oracle correctness
- **Promise:** The price used is for the correct asset, route and decimals.
- **Invariant template:** `assert(price(asset) == referencePrice(asset) within tolerance);`
- **How it typically breaks:** Wrong feed asset (BTC vs WBTC), wrong multi-hop route, missing oracle for a token.
- **Findings:** 1 (High 0, Medium 1); median n_finders 2; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** wrong exchange rate
- **Examples (fewest finders first):**
  - 2024-04-renzo M-12 (Medium, n_finders=2): Incorrect exchange rate provided to Balancer pools ([source](https://code4rena.com/reports/2024-04-renzo))

### 13. [A06] TVL completeness
- **Promise:** Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own.
- **Invariant template:** `assert(reportedTVL() == sumOverPositions(realValue(position)) + idleBalances + queuedWithdrawals + unclaimedRewards);`
- **How it typically breaks:** A connector omits unclaimed rewards, queued withdrawals or staked LP, double counts shared liquidity, or uses the wrong connector.
- **Findings:** 2 (High 2, Medium 0); median n_finders 46.0; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** queued withdrawals deflate TVL; withdraw queue balance wrong
- **Examples (fewest finders first):**
  - 2024-04-renzo H-02 (High, n_finders=23): Incorrect calculation of queued withdrawals can deflate TVL and increase ezETH mint rate ([source](https://code4rena.com/reports/2024-04-renzo))
  - 2024-04-renzo H-08 (High, n_finders=69): Incorrect withdraw queue balance in TVL calculation ([source](https://code4rena.com/reports/2024-04-renzo))

### 14. [G07] Reentrancy
- **Promise:** External calls and token callbacks cannot reenter to break state or guards.
- **Invariant template:** `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`
- **How it typically breaks:** Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts.
- **Findings:** 1 (High 1, Medium 0); median n_finders 7; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** nonReentrant receive blocks withdrawals
- **Examples (fewest finders first):**
  - 2024-04-renzo H-03 (High, n_finders=7): ETH withdrawals from EigenLayer always fail due to OperatorDelegator ’s nonReentrant receive() ([source](https://code4rena.com/reports/2024-04-renzo))

### 15. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 2 (High 0, Medium 2); median n_finders 23.5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** no slippage; no slippage/deadline
- **Examples (fewest finders first):**
  - 2023-11-kelp M-02 (Medium, n_finders=19): Lack of slippage control on LRTDepositPool.depositAsset ([source](https://code4rena.com/reports/2023-11-kelp))
  - 2024-04-renzo M-07 (Medium, n_finders=28): Lack of slippage and deadline during withdraw and deposit ([source](https://code4rena.com/reports/2024-04-renzo))

### 16. [B05] Cross-chain status correctness
- **Promise:** Cross-chain message status reflects the real outcome on the destination, and failures trigger refunds.
- **Invariant template:** `failOnDestination(); assert(status == FAILED); assert(refunded);`
- **How it typically breaks:** Status always success, callback failure ignored, tokens burned despite failure.
- **Findings:** 1 (High 0, Medium 1); median n_finders 8; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** cross-chain failure unhandled
- **Examples (fewest finders first):**
  - 2024-04-renzo M-08 (Medium, n_finders=8): Not handling the failure of cross chain messaging ([source](https://code4rena.com/reports/2024-04-renzo))

### 17. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 1 (High 1, Medium 0); median n_finders 41; crowd-miss 0.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** MEV on TVL changes
- **Examples (fewest finders first):**
  - 2024-04-renzo H-04 (High, n_finders=41): Withdrawals logic allows MEV exploits of TVL changes and zero-slippage zero-fee swaps ([source](https://code4rena.com/reports/2024-04-renzo))

### 18. [A02] Share-price / inflation
- **Promise:** No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for.
- **Invariant template:** `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`
- **How it typically breaks:** Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds.
- **Findings:** 1 (High 1, Medium 0); median n_finders 53; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** first staker manipulates price
- **Examples (fewest finders first):**
  - 2023-11-kelp H-03 (High, n_finders=53): The price of rsETH could be manipulated by the first staker ([source](https://code4rena.com/reports/2023-11-kelp))

### 19. [G06] Pause / restriction enforcement
- **Promise:** Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds.
- **Invariant template:** `pause(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals.
- **Findings:** 1 (High 0, Medium 1); median n_finders 25; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** pause not possible
- **Examples (fewest finders first):**
  - 2024-04-renzo M-02 (Medium, n_finders=25): Withdrawals and Claims are meant to be pausable, but it is not possible in practice ([source](https://code4rena.com/reports/2024-04-renzo))

### 20. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 1 (High 0, Medium 1); median n_finders 47; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** small deposits revert
- **Examples (fewest finders first):**
  - 2024-04-renzo M-09 (Medium, n_finders=47): Deposits will always revert if the amount being deposited is less than the bufferToFill value ([source](https://code4rena.com/reports/2024-04-renzo))

### 21. [S04] Accrue before change
- **Promise:** Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check.
- **Invariant template:** `accrue(); changeParam(); // ghost: assert(pendingBefore == settledBeforeChange)`
- **How it typically breaks:** Fee or IRM parameter changes, or liquidation checks, happen before pending amounts are updated.
- **Findings:** 1 (High 0, Medium 1); median n_finders 23; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** strategy update wrong issuance
- **Examples (fewest finders first):**
  - 2023-11-kelp M-01 (Medium, n_finders=23): Update in strategy will cause wrong issuance of shares ([source](https://code4rena.com/reports/2023-11-kelp))


## perps/derivatives  (107 findings, 38 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 8 (3/5) | 3 | 0.50 | 7.1 | fuzz |
| 2 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 6 (2/4) | 2.5 | 0.67 | 6.0 | fuzz |
| 3 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 5 (3/2) | 1 | 0.80 | 5.8 | manual-review |
| 4 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 7 (4/3) | 9 | 0.29 | 5.55 | fuzz |
| 5 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 6 (2/4) | 1.5 | 0.67 | 5.55 | fuzz |
| 6 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 5 (2/3) | 1 | 0.80 | 5.3 | fuzz |
| 7 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 5 (1/4) | 3 | 0.60 | 4.4 | fuzz |
| 8 | S03 | Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests. | 4 (1/3) | 2 | 0.75 | 3.9 | manual-review |
| 9 | T02 | Orders and settlements cannot be used to act on future or anticipated prices for free profit. | 4 (2/2) | 4 | 0.50 | 3.7 | manual-review |
| 10 | F01 | Fees charged equal the configured fee on every path, and are taken from the right party. | 3 (1/2) | 1 | 1.00 | 3.5 | symbolic |
| 11 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 5 (1/4) | 5 | 0.40 | 3.35 | symbolic |
| 12 | S04 | Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check. | 3 (1/2) | 1 | 0.67 | 3.1 | fuzz |
| 13 | L07 | Nobody else can push a healthy position into liquidation, and parameter changes don't liquidate positions that were healthy. | 3 (0/3) | 1 | 1.00 | 3.0 | fuzz |
| 14 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 2 (2/0) | 2.5 | 1.00 | 3.0 | fuzz |
| 15 | F02 | Collected fees and royalties reach the intended recipients in the intended proportions and are not stranded. | 2 (2/0) | 1.5 | 1.00 | 3.0 | symbolic |
| 16 | O02 | Oracle prices are validated against aggregator min/max bounds and invalid values. | 3 (0/3) | 1 | 0.67 | 2.6 | fuzz |
| 17 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 2 (1/1) | 2 | 1.00 | 2.5 | fuzz |
| 18 | O03 | Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance). | 3 (1/2) | 9 | 0.33 | 2.2 | fork-test |
| 19 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 2 (1/1) | 3.5 | 0.50 | 2.1 | fuzz |
| 20 | F05 | Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended. | 2 (0/2) | 1 | 1.00 | 2.0 | manual-review |
| 21 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 2 (0/2) | 1 | 1.00 | 2.0 | fork-test |
| 22 | G10 | Return values of token transfers/approvals and low-level calls are checked. | 2 (0/2) | 1 | 1.00 | 2.0 | manual-review |
| 23 | L02 | Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation. | 3 (0/3) | 5 | 0.33 | 1.9 | fuzz |
| 24 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 2 (1/1) | 3.5 | 0.50 | 1.9 | fuzz |
| 25 | G13 | Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed. | 2 (0/2) | 2.5 | 0.50 | 1.6 | manual-review |
| 26 | X03 | Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions). | 2 (0/2) | 4.5 | 0.50 | 1.6 | symbolic |
| 27 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 2 (0/2) | 5 | 0.00 | 1.2 | manual-review |
| 28 | L01 | A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 29 | R06 | Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 30 | O04 | The price used is for the correct asset, route and decimals. | 1 (0/1) | 1 | 1.00 | 1.0 | manual-review |
| 31 | R05 | The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish. | 1 (0/1) | 1 | 1.00 | 1.0 | fuzz |
| 32 | A06 | Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own. | 1 (1/0) | 7 | 0.00 | 0.9 | manual-review |
| 33 | L05 | Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators. | 1 (1/0) | 4 | 0.00 | 0.9 | fuzz |
| 34 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 2 (1/1) | 24.5 | 0.00 | 0.75 | fuzz |
| 35 | A05 | The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1. | 1 (0/1) | 4 | 0.00 | 0.6 | fuzz |
| 36 | L06 | Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable. | 1 (0/1) | 6 | 0.00 | 0.6 | fuzz |
| 37 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 1 (1/0) | 17 | 0.00 | 0.45 | fuzz |
| 38 | D01 | Amounts and limits are normalised across tokens and chains with different decimals. | 1 (1/0) | 21 | 0.00 | 0.45 | symbolic |

### 1. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 8 (High 3, Medium 5); median n_finders 3.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** min amounts wrong; missing slippage on addLiquidity; no slippage for bonders; no slippage for unswappable collateral; no slippage on ADL; no slippage on withdrawal; slippage not respected on failed swap; user slippage ignored
- **Examples (fewest finders first):**
  - 2023-02-gmx M-17 (Medium, n_finders=1): Slippage is not respected if PnL swap associated with a decrease order fails ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-28 (Medium, n_finders=1): Collateral tokens that cannot be automatically swapped to the PnL token, cannot have slippage applied to them ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx H-05 (High, n_finders=2): ADL operations do not have any slippage protection ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 2. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 6 (High 2, Medium 4); median n_finders 2.5; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** cannot withdraw one side; delegated ETH loss; excess sent to market; execution fee refund wrong; inverted comparison; no way to change claimable factor
- **Examples (fewest finders first):**
  - 2023-02-gmx M-02 (Medium, n_finders=1): [M-01] Incorrect refund of execution fee to user ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2024-05-predy M-07 (Medium, n_finders=1): Reallocation incorrectly sends the exceed quoteTokens to Market contract instead of reallocator ([source](https://code4rena.com/reports/2024-05-predy))
  - 2023-02-gmx H-10 (High, n_finders=2): Collateral cannot be claimed because there is no mechanism for the config keeper to change the claimable factor ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 3. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 5 (High 3, Medium 2); median n_finders 1; crowd-miss 0.8
- **Tool hint:** manual-review
- **Root-cause variants seen:** adjusted amounts wrong; price calls wrong order; wrong open interest; wrong parameter order; wrong transfer source
- **Examples (fewest finders first):**
  - 2023-02-gmx H-17 (High, n_finders=1): Incorrect `nextOpenInterest` values set for `priceImpact` ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx H-18 (High, n_finders=1): Incorrect parameter ordering in function call ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2024-05-predy H-04 (High, n_finders=1): Liquidation incorrectly tries to transfer token from Market instead of liquidator if remainingMargin is negative ([source](https://code4rena.com/reports/2024-05-predy))

### 4. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 7 (High 4, Medium 3); median n_finders 9; crowd-miss 0.286
- **Tool hint:** fuzz
- **Root-cause variants seen:** collateral halved; donation breaks settle; duplicate market in path; missing sync; pair steals another's liquidity; partial transfers wrong storage; swap amount wrong
- **Examples (fewest finders first):**
  - 2023-02-gmx H-13 (High, n_finders=1): Accounting breaks if end market appears multiple times in swap path ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2024-05-predy H-03 (High, n_finders=2): One pair can steal another pair’s Uniswap liquidity during reallocate() call if both pairs operate on the same Uniswap pool and both have the same upper and lower tick during reallocation ([source](https://code4rena.com/reports/2024-05-predy))
  - 2023-02-gmx M-14 (Medium, n_finders=4): Single-sided deposits that are auto-adjusted may have their collateral value cut in half ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 5. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 6 (High 2, Medium 4); median n_finders 1.5; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** auto-adjusted orders revert; bond reverts at times; market enabled not checked; peg module forced revert; premia calc DoS; range validation wrong
- **Examples (fewest finders first):**
  - 2023-08-dopex H-06 (High, n_finders=1): Bond operations will always revert at certain time when putOptionsRequired is true ([source](https://code4rena.com/reports/2023-08-dopex))
  - 2023-02-gmx M-36 (Medium, n_finders=1): _validateRange in Config does not check the input value as described ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-11-panoptic M-01 (Medium, n_finders=1): Premia calculation can cause DOS ([source](https://code4rena.com/reports/2023-11-panoptic))

### 6. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 5 (High 2, Medium 3); median n_finders 1; crowd-miss 0.8
- **Tool hint:** fuzz
- **Root-cause variants seen:** block range handling; funding timestamp time travel; price gaps break limit orders; unnecessary delay; wrong block number on L2
- **Examples (fewest finders first):**
  - 2023-02-gmx H-07 (High, n_finders=1): Limit orders are broken when there are price gaps ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-01 (Medium, n_finders=1): If block range it big and adl dosnt use currentblock in the order it will cause issues ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-16 (Medium, n_finders=1): Limit orders are unnecessarily delayed by a block ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 7. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 5 (High 1, Medium 4); median n_finders 3; crowd-miss 0.6
- **Tool hint:** fuzz
- **Root-cause variants seen:** delayed orders wrong price; previous block price used; sequencer check missing; stale Chainlink; stale price via long swap path
- **Examples (fewest finders first):**
  - 2023-02-gmx H-21 (High, n_finders=1): Creating an order of type MarketIncrease opens an attack vector where attacker can execute txs with stale prices by inputting a very extense swapPath ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-21 (Medium, n_finders=1): Trades in blocks where the bid or ask drops to zero will be priced using the previous block's price ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-06 (Medium, n_finders=3): Delayed orders won't use correct prices ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 8. [S03] Keeper / incentive alignment
- **Promise:** Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests.
- **Invariant template:** `performUpkeep(); assert(allRequiredStepsExecuted); assert(keeperReward <= gasSpent * maxRate);`
- **How it typically breaks:** Keepers skip steps, fail requests to collect fees, or are under-compensated.
- **Findings:** 4 (High 1, Medium 3); median n_finders 2.0; crowd-miss 0.75
- **Tool hint:** manual-review
- **Root-cause variants seen:** gas spikes block execution; keeper fails requests for fees; keeper fee too small on cancel; keeper undercompensated
- **Examples (fewest finders first):**
  - 2023-02-gmx M-31 (Medium, n_finders=1): Keeper can make deposits/orders/withdrawals fail and receive fee+rewards ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-33 (Medium, n_finders=1): when execute deposit fails, cancel deposit will be called which means that execution fee for keeper will be little for executing the cancellation depending on where the executeDeposit fails ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-09 (Medium, n_finders=3): Gas spikes after outages may prevent order execution ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 9. [T02] No free look / timing edge
- **Promise:** Orders and settlements cannot be used to act on future or anticipated prices for free profit.
- **Invariant template:** `placeOrder(); movePrice(); execute(); assert(noRiskFreeProfit);`
- **How it typically breaks:** Limit orders executed with future prices, keepers using old blocks, or predictable settlement.
- **Findings:** 4 (High 2, Medium 2); median n_finders 4.0; crowd-miss 0.5
- **Tool hint:** manual-review
- **Root-cause variants seen:** free look into future; keeper cancels with old blocks; settlement anticipation; timing avoids premium
- **Examples (fewest finders first):**
  - 2023-02-gmx H-15 (High, n_finders=1): Limit orders can be used to get a free look into the future ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-15 (Medium, n_finders=1): Malicious order keepers can trigger the cancellation of any order, with old blocks ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-08-dopex H-02 (High, n_finders=7): Put settlement can be anticipated and lead to user losses and bonding DoS ([source](https://code4rena.com/reports/2023-08-dopex))

### 10. [F01] Fee correctness
- **Promise:** Fees charged equal the configured fee on every path, and are taken from the right party.
- **Invariant template:** `uint256 f0 = feeBalance(); trade(x); assert(feeBalance() - f0 == expectedFee(x, configuredFee));`
- **How it typically breaks:** Fees skipped on some paths (new positions, replacement), double-charged, or taken from the wrong address.
- **Findings:** 3 (High 1, Medium 2); median n_finders 1; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** fee receiver double paid; fee receiver unpaid; fees charged while disabled
- **Examples (fewest finders first):**
  - 2023-02-gmx M-19 (Medium, n_finders=1): Position fees are still assessed even if the ability to decrease positions is disabled ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-26 (Medium, n_finders=1): Fee receiver does not get paid when collateral is enough to cover the funding fee, during liquidation ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx H-12 (High, n_finders=3): Fee receiver is given twice the amount of borrow fees it's owed ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 11. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 5 (High 1, Medium 4); median n_finders 5; crowd-miss 0.4
- **Tool hint:** symbolic
- **Root-cause variants seen:** funding fee rounding; multiply after divide; negative tick rounding; single precision for min/max; strike precision
- **Examples (fewest finders first):**
  - 2023-02-gmx M-03 (Medium, n_finders=1): A single precision value may not work for both the min and max prices ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-10 (Medium, n_finders=1): Insufficient funding fee rounding protection ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-32 (Medium, n_finders=5): Multiplication after Division error leading to larger precision loss ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 12. [S04] Accrue before change
- **Promise:** Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check.
- **Invariant template:** `accrue(); changeParam(); // ghost: assert(pendingBefore == settledBeforeChange)`
- **How it typically breaks:** Fee or IRM parameter changes, or liquidation checks, happen before pending amounts are updated.
- **Findings:** 3 (High 1, Medium 2); median n_finders 1; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** IRM params updated without accrual; fee state updated after checks; stale borrowing fees
- **Examples (fewest finders first):**
  - 2023-02-gmx H-02 (High, n_finders=1): Incorrect function call leads to stale borrowing fees ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-18 (Medium, n_finders=1): Global position-fee-related state not updated until _after_ liquidation checks are done ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2024-05-predy M-02 (Medium, n_finders=6): updateIRMParams does not call applyInterestForToken before updating irmParams which leads to incorrect calculation of interest rate for subsequent trades. ([source](https://code4rena.com/reports/2024-05-predy))

### 13. [L07] No forced liquidation
- **Promise:** Nobody else can push a healthy position into liquidation, and parameter changes don't liquidate positions that were healthy.
- **Invariant template:** `assert(healthFactor(victim)) ; thirdPartyAction(); assert(healthFactor(victim) >= before);`
- **How it typically breaks:** Third parties alter a position's collateral/debt, or collateral-requirement changes liquidate healthy positions.
- **Findings:** 3 (High 0, Medium 3); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** ADL candidate check missing; liquidation after requirement change; orders cannot execute to prevent liquidation
- **Examples (fewest finders first):**
  - 2023-02-gmx M-04 (Medium, n_finders=1): Liquidation shouldn't be used to close positions that were fully-collateralized prior to collateral requirement changes ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-11 (Medium, n_finders=1): Positions can still be liquidated even if orders to prevent it can't execute ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-23 (Medium, n_finders=1): Missing checks for whether a position is still an ADL candidate ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 14. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 2 (High 2, Medium 0); median n_finders 2.5; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** faked revert length; long revert reasons waste keeper gas
- **Examples (fewest finders first):**
  - 2023-02-gmx H-08 (High, n_finders=2): Malicious revert reasons with faked lengths can disrupt order execution ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx H-06 (High, n_finders=3): Keepers can be forced to waste gas with long revert messages ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 15. [F02] Fee distribution
- **Promise:** Collected fees and royalties reach the intended recipients in the intended proportions and are not stranded.
- **Invariant template:** `assert(paidToFeeReceiver == collectedFees * configuredShare);`
- **How it typically breaks:** Fee receiver paid twice or not at all, royalty recipients short-changed, or fees stuck.
- **Findings:** 2 (High 2, Medium 0); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** unpaid funding fees subtracted; wrong fee portion in pool value
- **Examples (fewest finders first):**
  - 2023-02-gmx H-20 (High, n_finders=1): Unpaid funding fees from wrong calculation are going to be substracted from the pool ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx H-14 (High, n_finders=2): Pool value calculation uses wrong portion of the borrowing fees ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 16. [O02] Oracle bounds
- **Promise:** Oracle prices are validated against aggregator min/max bounds and invalid values.
- **Invariant template:** `setOraclePrice(minAnswer); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** No minAnswer/maxAnswer check, off-by-one, negative or empty prices.
- **Findings:** 3 (High 0, Medium 3); median n_finders 1; crowd-miss 0.667
- **Tool hint:** fuzz
- **Root-cause variants seen:** empty feed price cancels orders; insufficient oracle validation; negative prices cancel orders
- **Examples (fewest finders first):**
  - 2023-02-gmx M-05 (Medium, n_finders=1): Negative prices will cause old orders to be canceled ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-07 (Medium, n_finders=1): `EmptyFeedPrice` will cause orders to be canceled ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx M-08 (Medium, n_finders=5): Insufficient oracle validation ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 17. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 2 (High 1, Medium 1); median n_finders 2.0; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** incomplete error handling; paused collateral blocks cancel
- **Examples (fewest finders first):**
  - 2023-02-gmx M-12 (Medium, n_finders=1): When underlying collateral tokens are paused, orders can't be canceled ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-02-gmx H-16 (High, n_finders=3): Incomplete error handling causes execution and freezing/cancelling of Deposits/Withdrawals/Orders to fail. ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 18. [O03] Oracle manipulation resistance
- **Promise:** Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance).
- **Invariant template:** `uint256 p0 = price(); manipulateSpot(); assert(price() within tolerance of p0);`
- **How it typically breaks:** Spot price or slot0 used, oracle observations rewound, or LP-derived prices manipulated.
- **Findings:** 3 (High 1, Medium 2); median n_finders 9; crowd-miss 0.333
- **Tool hint:** fork-test
- **Root-cause variants seen:** liquidity manipulation; oracle tampering; slot0 price manipulation
- **Examples (fewest finders first):**
  - 2023-02-gmx M-34 (Medium, n_finders=1): The oracle price could be tampered ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2024-05-predy H-01 (High, n_finders=9): Reallocation depends on the slot0 price, which can be manipulated ([source](https://code4rena.com/reports/2024-05-predy))
  - 2024-05-predy M-01 (Medium, n_finders=14): Liquidity manipulation is possible when trading ([source](https://code4rena.com/reports/2024-05-predy))

### 19. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 2 (High 1, Medium 1); median n_finders 3.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** drain deposit vault; owner not updated on transfer
- **Examples (fewest finders first):**
  - 2023-02-gmx H-01 (High, n_finders=3): WNT in depositVault can be drained by abusing initialLongToken/initialShortToken of CreateDepositParams ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-08-dopex M-07 (Medium, n_finders=4): The owner of RPDX Decaying Bonds is not updated on token transfers ([source](https://code4rena.com/reports/2023-08-dopex))

### 20. [F05] Economic design
- **Promise:** Discounts, bonuses, pegs and initial configurations create no free profit or arbitrage beyond what is intended.
- **Invariant template:** `uint256 v0 = attackerValue(); sequence(); assert(attackerValue() <= v0 + tol);`
- **How it typically breaks:** Bond discounts drain reserves, large exercises get excess discounts, or setup allows instant arbitrage.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.0; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** bond discounts drain reserves; virtual impact bypass
- **Examples (fewest finders first):**
  - 2023-02-gmx M-27 (Medium, n_finders=1): Virtual impacts can be trivially bypassed via structuring ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-08-dopex M-01 (Medium, n_finders=1): Bonding WETH discounts can drain WETH reserves of RdpxV2Core contract to zero ([source](https://code4rena.com/reports/2023-08-dopex))

### 21. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.0; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** block.timestamp deadline; sandwich reLP
- **Examples (fewest finders first):**
  - 2023-08-dopex M-08 (Medium, n_finders=1): reLPContract.reLP() is susceptible to sandwich attack due to user control over bond() ([source](https://code4rena.com/reports/2023-08-dopex))
  - 2023-08-dopex M-19 (Medium, n_finders=1): Using block.timestamp as the deadline/expiry invites MEV ([source](https://code4rena.com/reports/2023-08-dopex))

### 22. [G10] Return-value checks
- **Promise:** Return values of token transfers/approvals and low-level calls are checked.
- **Invariant template:** `useTokenReturningFalse(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Unchecked transfer/approve results treat failures as success.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.0; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** unchecked approve; unsafe transfer
- **Examples (fewest finders first):**
  - 2023-08-dopex M-18 (Medium, n_finders=1): Return values of approve() not checked ([source](https://code4rena.com/reports/2023-08-dopex))
  - 2023-08-dopex M-20 (Medium, n_finders=1): Unsafe use of transfer() / transferFrom() with IERC20 ([source](https://code4rena.com/reports/2023-08-dopex))

### 23. [L02] Liquidation liveness
- **Promise:** Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation.
- **Invariant template:** `makeUnhealthy(user); assert(canLiquidate(user));`
- **How it typically breaks:** Dust repayments or 1-wei liquidations front-run the liquidator, blacklisted recipients, sole-borrower edge cases, or minimum deposits delay liquidation.
- **Findings:** 3 (High 0, Medium 3); median n_finders 5; crowd-miss 0.333
- **Tool hint:** fuzz
- **Root-cause variants seen:** blacklisted recipient blocks liquidation; remove position DoS blocks liquidation; zero oracle price blocks liquidation
- **Examples (fewest finders first):**
  - 2023-02-gmx M-20 (Medium, n_finders=1): Positions cannot be liquidated once the oracle prices are zero ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2024-05-predy M-05 (Medium, n_finders=5): Possible DoS When calling GammaTradeMarket::_removePosition will cause user position to not be able to get liquidated ([source](https://code4rena.com/reports/2024-05-predy))
  - 2024-05-predy M-06 (Medium, n_finders=25): Vaults can become immune from liquidation by setting vault.recipient to a blacklisted quote token address ([source](https://code4rena.com/reports/2024-05-predy))

### 24. [G07] Reentrancy
- **Promise:** External calls and token callbacks cannot reenter to break state or guards.
- **Invariant template:** `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`
- **How it typically breaks:** Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts.
- **Findings:** 2 (High 1, Medium 1); median n_finders 3.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** ERC777 reentrancy steals fees; reentrancy on uninit pool
- **Examples (fewest finders first):**
  - 2023-11-panoptic M-04 (Medium, n_finders=3): Premium owed can be calculated as a very big number due to reentrancy on uninitialized pools ([source](https://code4rena.com/reports/2023-11-panoptic))
  - 2023-11-panoptic H-01 (High, n_finders=4): Attacker can steal all fees from SFPM in pools with ERC777 tokens ([source](https://code4rena.com/reports/2023-11-panoptic))

### 25. [G13] Signatures / replay
- **Promise:** Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed.
- **Invariant template:** `useSignature(sig); try useSignature(sig) { assert(false); } catch {}`
- **How it typically breaks:** Missing nonce/chain id, hash omits fields (e.g. fee), or EIP-712 domain wrong.
- **Findings:** 2 (High 0, Medium 2); median n_finders 2.5; crowd-miss 0.5
- **Tool hint:** manual-review
- **Root-cause variants seen:** callback validation birthday attack; cross-chain oracle replay
- **Examples (fewest finders first):**
  - 2023-02-gmx M-24 (Medium, n_finders=1): Oracles are vulnerable to cross-chain replay attacks ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-11-panoptic M-05 (Medium, n_finders=4): validateCallback() is vulnerable to a birthday attack ([source](https://code4rena.com/reports/2023-11-panoptic))

### 26. [X03] Arithmetic safety
- **Promise:** Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions).
- **Invariant template:** `use extreme values; assert(no revert from overflow && result correct);`
- **How it typically breaks:** Silent overflow in reserves, underflow locking deposits, unsafe uint128 casts, compiler bugs.
- **Findings:** 2 (High 0, Medium 2); median n_finders 4.5; crowd-miss 0.5
- **Tool hint:** symbolic
- **Root-cause variants seen:** bounded subtraction wrong; removed liquidity underflow
- **Examples (fewest finders first):**
  - 2023-02-gmx M-38 (Medium, n_finders=1): boundedSub() might fail to return the result that is bounded to prevent overflows ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-11-panoptic M-02 (Medium, n_finders=8): removedLiquidity can be underflowed to lock other user’s deposits ([source](https://code4rena.com/reports/2023-11-panoptic))

### 27. [G06] Pause / restriction enforcement
- **Promise:** Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds.
- **Invariant template:** `pause(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals.
- **Findings:** 2 (High 0, Medium 2); median n_finders 5.0; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** disabled feature cancels pending; pause bypass
- **Examples (fewest finders first):**
  - 2023-02-gmx M-30 (Medium, n_finders=4): Deposits/Withdrawals/Orders will be canceled if created before feature is disabled and attempted to be executed after ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))
  - 2023-08-dopex M-17 (Medium, n_finders=6): The RdpxV2Core contract allows anyone to call redeem tokens even if the contract is paused ([source](https://code4rena.com/reports/2023-08-dopex))

### 28. [L01] Solvency on borrow
- **Promise:** A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once.
- **Invariant template:** `borrow(user, x); assert(healthFactor(user) >= MIN_HF); assert(countedCollateral(user) == realCollateral(user));`
- **How it typically breaks:** Missing health checks, double-counted collateral via licensing, or collateral value inflated by manipulating LP value.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** PnL counted as collateral
- **Examples (fewest finders first):**
  - 2023-02-gmx M-22 (Medium, n_finders=1): PnL is incorrectly counted as collateral when determining whether to close positions automatically ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 29. [R06] No stranded entitlements
- **Promise:** Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends.
- **Invariant template:** `uint256 e = earned(user); trigger(killGauge | merge | emergencyWithdraw | underfund); assert(claimable(user) >= e);`
- **How it typically breaks:** Killing a gauge zeroes unclaimed rewards, merging lock NFTs drops rewards, or claims are capped by an underfunded balance.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** multiple claims wrong total
- **Examples (fewest finders first):**
  - 2023-02-gmx M-29 (Medium, n_finders=1): Users that have to claim collateral more than once for a time slot, may get the wrong total amount ([source](https://github.com/sherlock-audit/2023-02-gmx-judging/blob/main/README.md))

### 30. [O04] Oracle correctness
- **Promise:** The price used is for the correct asset, route and decimals.
- **Invariant template:** `assert(price(asset) == referencePrice(asset) within tolerance);`
- **How it typically breaks:** Wrong feed asset (BTC vs WBTC), wrong multi-hop route, missing oracle for a token.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** wrong price for quote pairs
- **Examples (fewest finders first):**
  - 2024-05-predy M-08 (Medium, n_finders=1): PriceFeed does not return to the correct price for quote pairs ([source](https://code4rena.com/reports/2024-05-predy))

### 31. [R05] Reward conservation
- **Promise:** The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish.
- **Invariant template:** `assert(sumClaimed(period) <= rewardsFunded(period)); assert(earned(user) is non-decreasing unless claimed);`
- **How it typically breaks:** Frequent reward-state updates, period stretching by outsiders, or remainders underflow.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** fees exceed earned
- **Examples (fewest finders first):**
  - 2023-11-panoptic M-03 (Medium, n_finders=1): The Main Invariant “Fees paid to a given user should not exceed the amount of fees earned by the liquidity owned by that user.” can be broken due to slight difference when computing collected fee ([source](https://code4rena.com/reports/2023-11-panoptic))

### 32. [A06] TVL completeness
- **Promise:** Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own.
- **Invariant template:** `assert(reportedTVL() == sumOverPositions(realValue(position)) + idleBalances + queuedWithdrawals + unclaimedRewards);`
- **How it typically breaks:** A connector omits unclaimed rewards, queued withdrawals or staked LP, double counts shared liquidity, or uses the wrong connector.
- **Findings:** 1 (High 1, Medium 0); median n_finders 7; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** assumes ownership of all LP
- **Examples (fewest finders first):**
  - 2023-08-dopex H-09 (High, n_finders=7): ReLPContract wrongfully assumes protocol owns all of the liquidity in the UniswapV2 pool ([source](https://code4rena.com/reports/2023-08-dopex))

### 33. [L05] Bad-debt handling
- **Promise:** Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators.
- **Invariant template:** `assert(protocolBadDebt == 0 || socialisedProportionally); `
- **How it typically breaks:** Challenge rewards drain reserves, queue order skews losses, residual bad debt unhandled, or unliquidatable positions.
- **Findings:** 1 (High 1, Medium 0); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** bypass negative margin check
- **Examples (fewest finders first):**
  - 2024-05-predy H-02 (High, n_finders=4): Liquidators can bypass remaining negative margin check and leave the loss to the protocol ([source](https://code4rena.com/reports/2024-05-predy))

### 34. [A02] Share-price / inflation
- **Promise:** No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for.
- **Invariant template:** `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`
- **How it typically breaks:** Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds.
- **Findings:** 2 (High 1, Medium 1); median n_finders 24.5; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** deposit/redeem immediate profit; early depositor manipulates share price
- **Examples (fewest finders first):**
  - 2023-08-dopex M-09 (Medium, n_finders=17): A malicious early depositor can manipulate the LP-Token price per share to take an unfair share of future user deposits ([source](https://code4rena.com/reports/2023-08-dopex))
  - 2023-08-dopex H-05 (High, n_finders=32): Users can get immediate profit when deposit and redeem in PerpetualAtlanticVaultLP ([source](https://code4rena.com/reports/2023-08-dopex))

### 35. [A05] Exchange-rate / backing monotonicity
- **Promise:** The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1.
- **Invariant template:** `uint256 r0 = exchangeRate(); accrueYield(); assert(exchangeRate() >= r0); assert(backing >= totalClaims);`
- **How it typically breaks:** Rate capped or computed with wrong units, free swaps, or backing drained by discounts.
- **Findings:** 1 (High 0, Medium 1); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** free swaps
- **Examples (fewest finders first):**
  - 2023-08-dopex M-02 (Medium, n_finders=4): The vault allows “free” swaps from WETH to RDPX ([source](https://code4rena.com/reports/2023-08-dopex))

### 36. [L06] Debt integrity
- **Promise:** Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable.
- **Invariant template:** `uint256 d0 = debt(user); action(); assert(debt(user) >= d0 - repaid);`
- **How it typically breaks:** Debt erased for free, mode changes disabling repayment, or borrowers escaping liquidation through side paths.
- **Findings:** 1 (High 0, Medium 1); median n_finders 6; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** OTM options never settled
- **Examples (fewest finders first):**
  - 2023-08-dopex M-03 (Medium, n_finders=6): No mechanism to settle out-of-money put options even after Bond receipt token is redeemed. ([source](https://code4rena.com/reports/2023-08-dopex))

### 37. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 1 (High 1, Medium 0); median n_finders 17; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** NFT locked
- **Examples (fewest finders first):**
  - 2023-08-dopex H-04 (High, n_finders=17): UniV3LiquidityAMO::recoverERC721 will cause ERC721 tokens to be permanently locked in rdpxV2Core ([source](https://code4rena.com/reports/2023-08-dopex))

### 38. [D01] Decimal normalisation
- **Promise:** Amounts and limits are normalised across tokens and chains with different decimals.
- **Invariant template:** `assert(normalise(amount, decimalsA) == normalise(equivalentAmount, decimalsB));`
- **How it typically breaks:** Per-user limits bypassed when the currency has fewer decimals, or valuations wrong across chains.
- **Findings:** 1 (High 1, Medium 0); median n_finders 21; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** oracle precision mismatch
- **Examples (fewest finders first):**
  - 2023-08-dopex H-07 (High, n_finders=21): Incorrect precision assumed from RdpxPriceOracle creates multiple issues related to value inflation/deflation ([source](https://code4rena.com/reports/2023-08-dopex))


## stablecoins/CDP  (61 findings, 29 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 4 (1/3) | 2.5 | 0.75 | 4.1 | fuzz |
| 2 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 6 (0/6) | 11 | 0.33 | 3.5 | manual-review |
| 3 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 4 (1/3) | 4 | 0.50 | 3.05 | fuzz |
| 4 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 4 (2/2) | 6 | 0.50 | 2.9 | fuzz |
| 5 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 4 (2/2) | 12.5 | 0.25 | 2.65 | fork-test |
| 6 | L02 | Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation. | 3 (3/0) | 14 | 0.33 | 2.4 | fuzz |
| 7 | X02 | Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs. | 4 (1/3) | 8 | 0.25 | 2.35 | fork-test |
| 8 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 3 (2/1) | 13 | 0.33 | 2.25 | fuzz |
| 9 | L05 | Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators. | 2 (2/0) | 11.5 | 0.50 | 1.95 | fuzz |
| 10 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 2 (1/1) | 7 | 0.00 | 1.5 | fuzz |
| 11 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 3 (0/3) | 12 | 0.00 | 1.2 | manual-review |
| 12 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 2 (1/1) | 25 | 0.00 | 1.05 | fuzz |
| 13 | L03 | Liquidation seizes and pays exactly the amounts the rules specify (debt repaid, collateral seized, bonus), across all collateral types. | 2 (1/1) | 24 | 0.00 | 1.05 | symbolic |
| 14 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 1 (0/1) | 1 | 1.00 | 1.0 | symbolic |
| 15 | X05 | Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494). | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 16 | L04 | Liquidating a liquidatable position is profitable for the liquidator. | 2 (0/2) | 15 | 0.00 | 0.9 | symbolic |
| 17 | L07 | Nobody else can push a healthy position into liquidation, and parameter changes don't liquidate positions that were healthy. | 1 (1/0) | 9 | 0.00 | 0.9 | fuzz |
| 18 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 2 (0/2) | 21 | 0.00 | 0.6 | manual-review |
| 19 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 1 (0/1) | 4 | 0.00 | 0.6 | fuzz |
| 20 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 1 (0/1) | 8 | 0.00 | 0.6 | fuzz |
| 21 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 1 (0/1) | 9 | 0.00 | 0.6 | fuzz |
| 22 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 1 (0/1) | 8 | 0.00 | 0.6 | fuzz |
| 23 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 1 (0/1) | 57 | 0.00 | 0.3 | manual-review |
| 24 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 1 (0/1) | 14 | 0.00 | 0.3 | fuzz |
| 25 | V01 | Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated. | 1 (0/1) | 13 | 0.00 | 0.3 | fuzz |
| 26 | L08 | Minimum collateral/debt limits prevent dust positions that are uneconomical to liquidate, and cannot be bypassed. | 1 (0/1) | 33 | 0.00 | 0.3 | fuzz |
| 27 | O03 | Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance). | 1 (0/1) | 33 | 0.00 | 0.3 | fork-test |
| 28 | D01 | Amounts and limits are normalised across tokens and chains with different decimals. | 1 (0/1) | 15 | 0.00 | 0.3 | symbolic |
| 29 | V03 | Governance processes (voting, proposals, gauge setup) can proceed and finalise as designed. | 1 (0/1) | 11 | 0.00 | 0.3 | manual-review |

### 1. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 4 (High 1, Medium 3); median n_finders 2.5; crowd-miss 0.75
- **Tool hint:** fuzz
- **Root-cause variants seen:** block.number on L2; challenge extension via bid; cooldown bypass; cooldown persists when off
- **Examples (fewest finders first):**
  - 2023-04-frankencoin H-03 (High, n_finders=2): When the challenge is successful, the user can send tokens to the position to avoid the position’s cooldown period being extended ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-04-frankencoin M-11 (Medium, n_finders=2): Later challengers can bid on the previous challenge to extend the expiration time of the previous challenge, so that their own challenge can succeed before the previous challenge and get challenge rewards ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-04-frankencoin M-04 (Medium, n_finders=3): anchorTime() will not work properly on Optimism due to use of block.number ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 2. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 6 (High 0, Medium 6); median n_finders 11.0; crowd-miss 0.333
- **Tool hint:** manual-review
- **Root-cause variants seen:** approved can approve others; cannot pause minter; fake actions contract bypasses tax; ownership transfer incomplete; permission function unusable; stale permissions after transfer
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-02 (Medium, n_finders=1): Old permissions in handlerCan mapping are still attached to the safeHandler of a transferred safe ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-10-opendollar M-07 (Medium, n_finders=1): Malicious users are able to bypass the Tax payment using making a Fake BasicActions Contract ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-10-opendollar M-15 (Medium, n_finders=9): transferSAFEOwnership() does not fully transfer ownership ([source](https://code4rena.com/reports/2023-10-opendollar))

### 3. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 4 (High 1, Medium 3); median n_finders 4.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** cannot adjust position; collateral to unmanaged address; handler lacks method; invalid withdraw check
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-08 (Medium, n_finders=1): Collateral could be transferred to an address, which is not SAFEHandler managed by the SAFEManager ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-04-frankencoin M-09 (Medium, n_finders=2): Unable to adjust position in some cases ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-10-opendollar M-06 (Medium, n_finders=6): SafeHandler contract doesn’t have any method to call to ODSafeManager.allowHandler() , lead to DOS in some function ([source](https://code4rena.com/reports/2023-10-opendollar))

### 4. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 4 (High 2, Medium 2); median n_finders 6.0; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** debt vs minted mismatch; double counting collateral; surplus auction calc wrong; wrong collateral/debt transfer
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-04 (Medium, n_finders=1): Mismatch between the SAFE generated debt and the amount of the system tokens minted for the user ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-10-opendollar M-13 (Medium, n_finders=1): ODSafeManager.enterSystem - Transfer wrong amount of collateral, debt ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-10-opendollar H-01 (High, n_finders=11): Incorrect calculations for Surplus Auction creation cause massive surplus imbalances ([source](https://code4rena.com/reports/2023-10-opendollar))

### 5. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 4 (High 2, Medium 2); median n_finders 12.5; crowd-miss 0.25
- **Tool hint:** fork-test
- **Root-cause variants seen:** challenge front-run deleverage; front-run loss notification; front-run vault removal; front-run withdrawal revert
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-15 (Medium, n_finders=1): notifyLoss can be frontrun by redeem ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-04-frankencoin H-01 (High, n_finders=10): Challenges can be frontrun with de-leveraging to cause lossses for challengers ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2024-04-dyad H-04 (High, n_finders=15): Attacker can frontrun user’s withdrawals to make them revert without costs ([source](https://code4rena.com/reports/2024-04-dyad))

### 6. [L02] Liquidation liveness
- **Promise:** Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation.
- **Invariant template:** `makeUnhealthy(user); assert(canLiquidate(user));`
- **How it typically breaks:** Dust repayments or 1-wei liquidations front-run the liquidator, blacklisted recipients, sole-borrower edge cases, or minimum deposits delay liquidation.
- **Findings:** 3 (High 3, Medium 0); median n_finders 14; crowd-miss 0.333
- **Tool hint:** fuzz
- **Root-cause variants seen:** liquidation reverts; no partial liquidation; owner denies liquidation
- **Examples (fewest finders first):**
  - 2023-04-frankencoin H-05 (High, n_finders=1): Position owners can deny liquidations ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2024-04-dyad H-07 (High, n_finders=14): Missing enough exogenous collateral check in VaultManagerV2::liquidate makes the liquidation revert even if (DYAD Minted > Non Kerosene Value) ([source](https://code4rena.com/reports/2024-04-dyad))
  - 2024-04-dyad H-02 (High, n_finders=16): Inability to perform partial liquidations allows huge positions to accrue bad debt in the system ([source](https://code4rena.com/reports/2024-04-dyad))

### 7. [X02] External integration
- **Promise:** Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs.
- **Invariant template:** `integrate(); assert(success && result matches spec);`
- **How it typically breaks:** Obsolete staking assumptions, wrong router methods, chain-specific differences, assumed 1:1 pegs.
- **Findings:** 4 (High 1, Medium 3); median n_finders 8.0; crowd-miss 0.25
- **Tool hint:** fork-test
- **Root-cause variants seen:** auction market conditions; missing oracle method; safe manager update breaks minting; test addresses in code
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-12 (Medium, n_finders=1): Auctions fail to account for network and market conditions ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-10-opendollar M-03 (Medium, n_finders=5): Updating SafeManager address in the Vault721 will disable NFV minting ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-10-opendollar M-11 (Medium, n_finders=11): Test addresses and incorrect interface in code prevent integration with UniswapV3 and Camelot ([source](https://code4rena.com/reports/2023-10-opendollar))

### 8. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 3 (High 2, Medium 1); median n_finders 13; crowd-miss 0.333
- **Tool hint:** fuzz
- **Root-cause variants seen:** front-run min shares DoS; transfer to zero DoS; zero-value deposit DoS
- **Examples (fewest finders first):**
  - 2023-04-frankencoin H-04 (High, n_finders=1): Transfer position ownership to addr(0) to DoS end() challenge ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-10-ethena M-04 (Medium, n_finders=13): Malicious users can front-run to cause a denial of service (DoS) for StakedUSDe due to MinShares checks ([source](https://code4rena.com/reports/2023-10-ethena))
  - 2024-04-dyad H-03 (High, n_finders=86): Attacker can make 0 value deposit() calls to deny user from redeeming or withdrawing collateral ([source](https://code4rena.com/reports/2024-04-dyad))

### 9. [L05] Bad-debt handling
- **Promise:** Bad debt is recognised and socialised fairly, cannot be created for free, and cannot be left with the protocol by liquidators.
- **Invariant template:** `assert(protocolBadDebt == 0 || socialisedProportionally); `
- **How it typically breaks:** Challenge rewards drain reserves, queue order skews losses, residual bad debt unhandled, or unliquidatable positions.
- **Findings:** 2 (High 2, Medium 0); median n_finders 11.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** challenger reward drains reserves; debt auction without debt
- **Examples (fewest finders first):**
  - 2023-10-opendollar H-02 (High, n_finders=3): Missing debt check lets users start a debt auction of non-existent debt ([source](https://code4rena.com/reports/2023-10-opendollar))
  - 2023-04-frankencoin H-06 (High, n_finders=20): CHALLENGER_REWARD can be used to drain reserves and free mint ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 10. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 2 (High 1, Medium 1); median n_finders 7.0; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** double entrypoint token; transfer failure DoS
- **Examples (fewest finders first):**
  - 2023-04-frankencoin H-02 (High, n_finders=4): Double-entrypoint collateral token allows position owner to withdraw underlying collateral without repaying ZCHF ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2023-04-frankencoin M-07 (Medium, n_finders=10): Need alternative ways for fund transfer in end() to prevent DoS ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 11. [G12] Initialisation / deployment / upgrades
- **Promise:** Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions.
- **Invariant template:** `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`
- **How it typically breaks:** Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses.
- **Findings:** 3 (High 0, Medium 3); median n_finders 12; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** factory reorg; incorrect deployment; missing deployment call
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-14 (Medium, n_finders=4): Re-org attack in factory ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2024-04-dyad M-03 (Medium, n_finders=12): setUnboundedKerosineVault not called during deployment, causing reverts when querying for Kerosene value after adding it as a Kerosene vault ([source](https://code4rena.com/reports/2024-04-dyad))
  - 2024-04-dyad M-08 (Medium, n_finders=35): Incorrect deployment/missing contract will break functionality ([source](https://code4rena.com/reports/2024-04-dyad))

### 12. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 2 (High 1, Medium 1); median n_finders 25.0; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** denied position cannot withdraw; kerosene stuck
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-05 (Medium, n_finders=6): Owner of Denied Position is not able to withdraw collateral until expiry ([source](https://code4rena.com/reports/2023-04-frankencoin))
  - 2024-04-dyad H-08 (High, n_finders=44): Users can get their Kerosene stuck until TVL becomes greater than Dyad’s supply ([source](https://code4rena.com/reports/2024-04-dyad))

### 13. [L03] Liquidation amounts
- **Promise:** Liquidation seizes and pays exactly the amounts the rules specify (debt repaid, collateral seized, bonus), across all collateral types.
- **Invariant template:** `liquidate(user); assert(collateralSeized <= debtRepaid * (1 + bonus)); assert(allCollateralTypesMoved);`
- **How it typically breaks:** Max-uint repayment seizes extra, wrong units, or one collateral type not moved.
- **Findings:** 2 (High 1, Medium 1); median n_finders 24.0; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** bonus logic wrong; collateral not moved on liquidation
- **Examples (fewest finders first):**
  - 2024-04-dyad M-01 (Medium, n_finders=9): Liquidation bonus logic is wrong ([source](https://code4rena.com/reports/2024-04-dyad))
  - 2024-04-dyad H-09 (High, n_finders=39): Kerosene collateral is not being moved on liquidation, exposing liquidators to loss ([source](https://code4rena.com/reports/2024-04-dyad))

### 14. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** rounding direction
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-08 (Medium, n_finders=1): initializeClone() price calculation should round up ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 15. [X05] Standard compliance
- **Promise:** Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494).
- **Invariant template:** `run ERC-4626 property tests;`
- **How it typically breaks:** Preview/max functions wrong, metadata non-compliance, decimals misreported.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** ERC721 metadata non-compliance
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-09 (Medium, n_finders=3): Vault721.tokenURI does not comply with ERC721 - Metadata specification ([source](https://code4rena.com/reports/2023-10-opendollar))

### 16. [L04] Liquidator incentive
- **Promise:** Liquidating a liquidatable position is profitable for the liquidator.
- **Invariant template:** `uint256 p0 = liquidatorValue(); liquidate(user); assert(liquidatorValue() > p0);`
- **How it typically breaks:** Liquidation fee or profit mis-calculated, so positions are never liquidated.
- **Findings:** 2 (High 0, Medium 2); median n_finders 15.0; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** no incentive when CR<=1; unprofitable liquidation
- **Examples (fewest finders first):**
  - 2024-04-dyad M-04 (Medium, n_finders=6): Liquidating positions with bounded Kerosen could be unprofitable for liquidators ([source](https://code4rena.com/reports/2024-04-dyad))
  - 2024-04-dyad M-02 (Medium, n_finders=24): No incentive to liquidate when CR <= 1 as asset received < dyad burned ([source](https://code4rena.com/reports/2024-04-dyad))

### 17. [L07] No forced liquidation
- **Promise:** Nobody else can push a healthy position into liquidation, and parameter changes don't liquidate positions that were healthy.
- **Invariant template:** `assert(healthFactor(victim)) ; thirdPartyAction(); assert(healthFactor(victim) >= before);`
- **How it typically breaks:** Third parties alter a position's collateral/debt, or collateral-requirement changes liquidate healthy positions.
- **Findings:** 1 (High 1, Medium 0); median n_finders 9; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** flash loan protection bypass
- **Examples (fewest finders first):**
  - 2024-04-dyad H-10 (High, n_finders=9): Flash loan protection mechanism can be bypassed via self-liquidations ([source](https://code4rena.com/reports/2024-04-dyad))

### 18. [G06] Pause / restriction enforcement
- **Promise:** Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds.
- **Invariant template:** `pause(); try action() { assert(false); } catch {}`
- **How it typically breaks:** Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals.
- **Findings:** 2 (High 0, Medium 2); median n_finders 21.0; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** restricted role withdraws; restriction bypass via approval
- **Examples (fewest finders first):**
  - 2023-10-ethena M-02 (Medium, n_finders=20): Soft Restricted Staker Role can withdraw stUSDe for USDe ([source](https://code4rena.com/reports/2023-10-ethena))
  - 2023-10-ethena M-01 (Medium, n_finders=22): FULL_RESTRICTED Stakers can bypass restriction through approvals ([source](https://code4rena.com/reports/2023-10-ethena))

### 19. [A02] Share-price / inflation
- **Promise:** No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for.
- **Invariant template:** `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`
- **How it typically breaks:** Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds.
- **Findings:** 1 (High 0, Medium 1); median n_finders 4; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** share manipulation
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-03 (Medium, n_finders=4): Manipulation of total share amount might cause future depositors to lose their assets ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 20. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 1 (High 0, Medium 1); median n_finders 8; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** no slippage
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-10 (Medium, n_finders=8): No slippage control when minting and redeeming FPS ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 21. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 1 (High 0, Medium 1); median n_finders 9; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** burn others' debt token
- **Examples (fewest finders first):**
  - 2024-04-dyad M-07 (Medium, n_finders=9): VaultManagerV2.sol::burnDyad function is missing an isDNftOwner modifier, allowing a user to burn another user’s minted DYAD ([source](https://code4rena.com/reports/2024-04-dyad))

### 22. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 1 (High 0, Medium 1); median n_finders 8; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** cannot retrieve price
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-14 (Medium, n_finders=8): Unable to retrieve price information with CamelotRelayer contract ([source](https://code4rena.com/reports/2023-10-opendollar))

### 23. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 1 (High 0, Medium 1); median n_finders 57; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** cap table restructure wrong
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-01 (Medium, n_finders=57): Function restructureCapTable() in Equity.sol not functioning as expected ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 24. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 1 (High 0, Medium 1); median n_finders 14; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** limit reduced by clones
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-02 (Medium, n_finders=14): POSITION LIMIT COULD BE FULLY REDUCED TO ZERO BY CLONES ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 25. [V01] Vote integrity
- **Promise:** Voting power is counted once per voter, tallied correctly, and thresholds cannot be manipulated.
- **Invariant template:** `vote(user); try vote(user) { } catch {}; assert(tally == sum of unique voting power);`
- **How it typically breaks:** Repeated voting, reuse of voting tokens, wrong approvals counted, or supply burns lowering thresholds.
- **Findings:** 1 (High 0, Medium 1); median n_finders 13; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** collusion restricts minting
- **Examples (fewest finders first):**
  - 2023-04-frankencoin M-06 (Medium, n_finders=13): Challengers and bidders can collude together to restrict the minting of position owner ([source](https://code4rena.com/reports/2023-04-frankencoin))

### 26. [L08] Dust positions
- **Promise:** Minimum collateral/debt limits prevent dust positions that are uneconomical to liquidate, and cannot be bypassed.
- **Invariant template:** `openPosition(dust); assert(reverted || liquidationProfitable(dust));`
- **How it typically breaks:** Minimum checks bypassed or set too low.
- **Findings:** 1 (High 0, Medium 1); median n_finders 33; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** dust positions
- **Examples (fewest finders first):**
  - 2024-04-dyad M-05 (Medium, n_finders=33): No incentive to liquidate small positions could result in protocol going underwater ([source](https://code4rena.com/reports/2024-04-dyad))

### 27. [O03] Oracle manipulation resistance
- **Promise:** Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance).
- **Invariant template:** `uint256 p0 = price(); manipulateSpot(); assert(price() within tolerance of p0);`
- **How it typically breaks:** Spot price or slot0 used, oracle observations rewound, or LP-derived prices manipulated.
- **Findings:** 1 (High 0, Medium 1); median n_finders 33; crowd-miss 0.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** collateral price manipulable
- **Examples (fewest finders first):**
  - 2024-04-dyad M-09 (Medium, n_finders=33): Value of kerosene can be manipulated to force liquidate users ([source](https://code4rena.com/reports/2024-04-dyad))

### 28. [D01] Decimal normalisation
- **Promise:** Amounts and limits are normalised across tokens and chains with different decimals.
- **Invariant template:** `assert(normalise(amount, decimalsA) == normalise(equivalentAmount, decimalsB));`
- **How it typically breaks:** Per-user limits bypassed when the currency has fewer decimals, or valuations wrong across chains.
- **Findings:** 1 (High 0, Medium 1); median n_finders 15; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** decimal limitation
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-05 (Medium, n_finders=15): Decimal Limitation in CamelotRelayer and UniV3Relayer Contract Deployment ([source](https://code4rena.com/reports/2023-10-opendollar))

### 29. [V03] Governance liveness
- **Promise:** Governance processes (voting, proposals, gauge setup) can proceed and finalise as designed.
- **Invariant template:** `assert(canVote && canFinalize);`
- **How it typically breaks:** Votes blocked by bribe rewarders, uninitialized gauges, or voting periods too short.
- **Findings:** 1 (High 0, Medium 1); median n_finders 11; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** voting periods too short
- **Examples (fewest finders first):**
  - 2023-10-opendollar M-10 (Medium, n_finders=11): Due to extremely short votingDelay and votingPeriod , governance is practically impossible ([source](https://code4rena.com/reports/2023-10-opendollar))


## staking/rewards/gauges  (13 findings, 10 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 1 (1/0) | 3 | 1.00 | 1.5 | fuzz |
| 2 | R05 | The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish. | 3 (2/1) | 25 | 0.00 | 1.2 | fuzz |
| 3 | R02 | A position or stake is credited for rewards only once, and reward checkpoints are correct when reward tokens are removed and re-added. | 1 (0/1) | 3 | 1.00 | 1.0 | fuzz |
| 4 | R01 | Each reward or entitlement can be claimed or paid at most once. | 1 (0/1) | 2 | 1.00 | 1.0 | fuzz |
| 5 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 2 (0/2) | 10.5 | 0.00 | 0.9 | symbolic |
| 6 | S01 | Staking tiers and lock multipliers reflect the user's current stake and lock duration. | 1 (1/0) | 8 | 0.00 | 0.9 | fuzz |
| 7 | R06 | Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends. | 1 (1/0) | 34 | 0.00 | 0.45 | fuzz |
| 8 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 1 (0/1) | 26 | 0.00 | 0.3 | fuzz |
| 9 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 1 (0/1) | 18 | 0.00 | 0.3 | manual-review |
| 10 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 1 (0/1) | 28 | 0.00 | 0.3 | fuzz |

### 1. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 1 (High 1, Medium 0); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** release breaks staked total
- **Examples (fewest finders first):**
  - 2024-03-gitcoin H-01 (High, n_finders=3): userTotalStaked invariant will be broken due to vulnerable implementations in release() ([source](https://code4rena.com/reports/2024-03-gitcoin))

### 2. [R05] Reward conservation
- **Promise:** The sum of all user reward claims for a period never exceeds the rewards funded for that period, and frequent updates cannot make rewards vanish.
- **Invariant template:** `assert(sumClaimed(period) <= rewardsFunded(period)); assert(earned(user) is non-decreasing unless claimed);`
- **How it typically breaks:** Frequent reward-state updates, period stretching by outsiders, or remainders underflow.
- **Findings:** 3 (High 2, Medium 1); median n_finders 25; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** anyone dilutes reward timeframe; frequent updates zero rewards; interest drop when count grows
- **Examples (fewest finders first):**
  - 2025-05-layeredge H-02 (High, n_finders=16): When `stakerCountInTree` Increases, Some Users May Receive Less Interest ([source](https://github.com/sherlock-audit/2025-05-layeredge-judging/blob/main/README.md))
  - 2025-03-symm-io-stacking H-01 (High, n_finders=25): USDC rewards will not be distributed if `_updateRewardsStates` is triggered too often ([source](https://github.com/sherlock-audit/2025-03-symm-io-stacking-judging/blob/main/README.md))
  - 2025-03-symm-io-stacking M-04 (Medium, n_finders=100): Malicious User can dilute staking Rewards to a longer timeframe ([source](https://github.com/sherlock-audit/2025-03-symm-io-stacking-judging/blob/main/README.md))

### 3. [R02] No double counting
- **Promise:** A position or stake is credited for rewards only once, and reward checkpoints are correct when reward tokens are removed and re-added.
- **Invariant template:** `uint256 r1 = earned(user); memorialise(user); assert(earned(user) == r1);`
- **How it typically breaks:** Repeated memorialise calls or re-added reward tokens reuse stale checkpoints and inflate rewards.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** re-added reward token stale checkpoint
- **Examples (fewest finders first):**
  - 2025-03-symm-io-stacking M-02 (Medium, n_finders=3): Readding the reward token causes userRewardPerTokenPaid to be incorrect for some users, resulting in them receiving too many rewards. ([source](https://github.com/sherlock-audit/2025-03-symm-io-stacking-judging/blob/main/README.md))

### 4. [R01] Claim-once
- **Promise:** Each reward or entitlement can be claimed or paid at most once.
- **Invariant template:** `claim(user, epoch); uint256 b = token.balanceOf(user); claim(user, epoch); assert(token.balanceOf(user) == b);`
- **How it typically breaks:** Missing already-claimed flag, resettable vesting plans, or proofs not bound to a slot.
- **Findings:** 1 (High 0, Medium 1); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** double spending vesting
- **Examples (fewest finders first):**
  - 2025-03-symm-io-stacking M-05 (Medium, n_finders=2): Double spending attack in the Vesting contract ([source](https://github.com/sherlock-audit/2025-03-symm-io-stacking-judging/blob/main/README.md))

### 5. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 2 (High 0, Medium 2); median n_finders 10.5; crowd-miss 0.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** division precision loss; frequent updates lose precision
- **Examples (fewest finders first):**
  - 2024-07-kwenta-staking-contracts M-01 (Medium, n_finders=4): Attacker will prevent distribution of USDC to stakers through frequent reward updates ([source](https://github.com/sherlock-audit/2024-07-kwenta-staking-contracts-judging/blob/main/README.md))
  - 2024-10-gamma-rewarder M-01 (Medium, n_finders=17): Division precision loss in `createDistribution` function lead to incorrect distribution of rewards in `GammaRewarder.sol` ([source](https://github.com/sherlock-audit/2024-10-gamma-rewarder-judging/blob/main/README.md))

### 6. [S01] Tier / multiplier correctness
- **Promise:** Staking tiers and lock multipliers reflect the user's current stake and lock duration.
- **Invariant template:** `extendLock(user, longer); assert(multiplier(user) == multiplierFor(longer));`
- **How it typically breaks:** Tier tracking wrong when a staker exits; multiplier uses the initial rather than new lock duration.
- **Findings:** 1 (High 1, Medium 0); median n_finders 8; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** tier tracking wrong on exit
- **Examples (fewest finders first):**
  - 2025-05-layeredge H-01 (High, n_finders=8): Incorrect tier tracking when tier 3 staker exits in a certain case ([source](https://github.com/sherlock-audit/2025-05-layeredge-judging/blob/main/README.md))

### 7. [R06] No stranded entitlements
- **Promise:** Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends.
- **Invariant template:** `uint256 e = earned(user); trigger(killGauge | merge | emergencyWithdraw | underfund); assert(claimable(user) >= e);`
- **How it typically breaks:** Killing a gauge zeroes unclaimed rewards, merging lock NFTs drops rewards, or claims are capped by an underfunded balance.
- **Findings:** 1 (High 1, Medium 0); median n_finders 34; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** claim restriction blocks later epochs
- **Examples (fewest finders first):**
  - 2024-10-gamma-rewarder H-01 (High, n_finders=34): Claim Restriction Prevents Users from Claiming Multiple Epochs ([source](https://github.com/sherlock-audit/2024-10-gamma-rewarder-judging/blob/main/README.md))

### 8. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 1 (High 0, Medium 1); median n_finders 26; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** unbounded history array
- **Examples (fewest finders first):**
  - 2025-05-layeredge M-01 (Medium, n_finders=26): stakerTierHistory is an unbound array that can be extended such that a user's funds are permamently lost ([source](https://github.com/sherlock-audit/2025-05-layeredge-judging/blob/main/README.md))

### 9. [G12] Initialisation / deployment / upgrades
- **Promise:** Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions.
- **Invariant template:** `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`
- **How it typically breaks:** Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses.
- **Findings:** 1 (High 0, Medium 1); median n_finders 18; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** wrong initializer modifier
- **Examples (fewest finders first):**
  - 2025-03-symm-io-stacking M-01 (Medium, n_finders=18): Incorrect initializer modifier in Vesting contract prevents proper initialization ([source](https://github.com/sherlock-audit/2025-03-symm-io-stacking-judging/blob/main/README.md))

### 10. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 1 (High 0, Medium 1); median n_finders 28; crowd-miss 0.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** bad check blocks adding
- **Examples (fewest finders first):**
  - 2025-03-symm-io-stacking M-03 (Medium, n_finders=28): Bad check in `Vesting.sol::_resetVestingPlans` will prevent users from adding additional liquidity in `SymmVesting.sol` ([source](https://github.com/sherlock-audit/2025-03-symm-io-stacking-judging/blob/main/README.md))


## vaults/ERC4626/yield  (126 findings, 33 promise patterns)

| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |
|---|---|---|---|---|---|---|---|
| 1 | A06 | Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own. | 22 (12/10) | 3.5 | 0.50 | 18.65 | manual-review |
| 2 | X02 | Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs. | 8 (2/6) | 1 | 1.00 | 8.5 | fork-test |
| 3 | L01 | A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once. | 6 (3/3) | 2.5 | 0.75 | 5.9 | fuzz |
| 4 | S03 | Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests. | 7 (0/7) | 2 | 0.75 | 5.1 | manual-review |
| 5 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 8 (0/8) | 1.5 | 1.00 | 5.0 | fuzz |
| 6 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 7 (2/5) | 8.5 | 0.50 | 4.5 | manual-review |
| 7 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 5 (0/5) | 1 | 1.00 | 4.5 | fuzz |
| 8 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 4 (2/2) | 1.5 | 0.75 | 4.4 | fuzz |
| 9 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 5 (1/4) | 2.5 | 0.50 | 4.0 | fuzz |
| 10 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 4 (2/2) | 1 | 0.67 | 3.65 | manual-review |
| 11 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 3 (1/2) | 2 | 1.00 | 3.5 | fork-test |
| 12 | D01 | Amounts and limits are normalised across tokens and chains with different decimals. | 3 (1/2) | 2 | 1.00 | 3.5 | symbolic |
| 13 | X05 | Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494). | 5 (0/5) | 2 | 1.00 | 3.0 | fuzz |
| 14 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 3 (0/3) | 1 | 1.00 | 3.0 | fuzz |
| 15 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 4 (1/3) | 3 | 1.00 | 2.75 | fuzz |
| 16 | O04 | The price used is for the correct asset, route and decimals. | 3 (2/1) | 2 | 1.00 | 2.75 | manual-review |
| 17 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 3 (2/1) | 10 | 0.33 | 2.7 | fuzz |
| 18 | A05 | The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1. | 2 (1/1) | 1.5 | 1.00 | 2.5 | fuzz |
| 19 | R06 | Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends. | 2 (0/2) | 1.5 | 1.00 | 2.0 | fuzz |
| 20 | X03 | Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions). | 2 (0/2) | 1.5 | 1.00 | 2.0 | symbolic |
| 21 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 2 (1/1) | 1 | 1.00 | 2.0 | fuzz |
| 22 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 2 (1/1) | 4.5 | 0.50 | 1.9 | fuzz |
| 23 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 3 (0/3) | n/a | n/a | 1.5 | fuzz |
| 24 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 3 (0/3) | n/a | n/a | 1.5 | fuzz |
| 25 | X04 | Inline assembly and low-level code are free of known compiler bugs. | 1 (0/1) | 3 | 1.00 | 1.0 | manual-review |
| 26 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 1 (0/1) | 1 | 1.00 | 1.0 | symbolic |
| 27 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 2 (0/2) | 9.5 | 0.00 | 0.9 | manual-review |
| 28 | F03 | Fee shares owed to the protocol can be minted whenever owed, including after small TVL drops or bad debt. | 1 (0/1) | n/a | n/a | 0.5 | fuzz |
| 29 | G13 | Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed. | 1 (0/1) | n/a | n/a | 0.5 | manual-review |
| 30 | O02 | Oracle prices are validated against aggregator min/max bounds and invalid values. | 1 (0/1) | n/a | n/a | 0.5 | fuzz |
| 31 | O03 | Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance). | 1 (0/1) | n/a | n/a | 0.5 | fork-test |
| 32 | L06 | Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable. | 1 (0/1) | n/a | n/a | 0.5 | fuzz |
| 33 | S04 | Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check. | 1 (0/1) | n/a | n/a | 0.5 | fuzz |

### 1. [A06] TVL completeness
- **Promise:** Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own.
- **Invariant template:** `assert(reportedTVL() == sumOverPositions(realValue(position)) + idleBalances + queuedWithdrawals + unclaimedRewards);`
- **How it typically breaks:** A connector omits unclaimed rewards, queued withdrawals or staked LP, double counts shared liquidity, or uses the wrong connector.
- **Findings:** 22 (High 12, Medium 10); median n_finders 3.5; crowd-miss 0.5; 10 with unknown finder count
- **Tool hint:** manual-review
- **Root-cause variants seen:** TVL errors; TVL incomplete; TVL incorrect; assumes ownership of all liquidity; boosted LP excluded; holding positions mishandled; position deleted without full withdrawal; position never updated
- **Examples (fewest finders first):**
  - 2024-04-noya H-21 (High, n_finders=1): Decreasing a position in PendleConnector will remove it even if there’s still a stake at Penpie ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya H-22 (High, n_finders=1): Invalid calculation of position TVL in Pendle connector ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-22 (Medium, n_finders=1): In the SNXV3Connector, unclaimed rewards are not included in the calculation of the connectors TVL ([source](https://code4rena.com/reports/2024-04-noya))

### 2. [X02] External integration
- **Promise:** Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs.
- **Invariant template:** `integrate(); assert(success && result matches spec);`
- **How it typically breaks:** Obsolete staking assumptions, wrong router methods, chain-specific differences, assumed 1:1 pegs.
- **Findings:** 8 (High 2, Medium 6); median n_finders 1; crowd-miss 1.0; 1 with unknown finder count
- **Tool hint:** fork-test
- **Root-cause variants seen:** approval ignores interest; burn path broken; chain-specific integration broken; incompatible ERC4626 vaults; loss in connector deposit; native ETH unhandled; obsolete staking assumption; withdraw market order
- **Examples (fewest finders first):**
  - 2024-04-noya H-05 (High, n_finders=1): Loss of funds in PendleConnector.depositIntoMarket() ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-15 (Medium, n_finders=1): PendleConnector::_getPositionTVL will revert in the current implementation because there is no need to stake the LP tokens anymore ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-33 (Medium, n_finders=1): FraxConnector.sol#repay approved amount of tokens does NOT account for latest interest, which may cause DoS while repaying ([source](https://code4rena.com/reports/2024-04-noya))

### 3. [L01] Solvency on borrow
- **Promise:** A position can borrow or mint only if it stays above the minimum collateral / health-factor requirement, counting each collateral once.
- **Invariant template:** `borrow(user, x); assert(healthFactor(user) >= MIN_HF); assert(countedCollateral(user) == realCollateral(user));`
- **How it typically breaks:** Missing health checks, double-counted collateral via licensing, or collateral value inflated by manipulating LP value.
- **Findings:** 6 (High 3, Medium 3); median n_finders 2.5; crowd-miss 0.75; 2 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** borrow beyond supplied; collateral check misordered; health factor ignored; health factor not checked on open; mint below health factor; missing borrow check
- **Examples (fewest finders first):**
  - 2024-04-noya H-17 (High, n_finders=1): PrismaConnector can mint a position below the desired health factor ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-32 (Medium, n_finders=2): PrismaConnector.sol should also check health factor in openTrove() function ([source](https://code4rena.com/reports/2024-04-noya))
  - 2023-07-pooltogether H-07 (High, n_finders=3): _requireVaultCollateralized() is called at the beginning of the functions mintYieldFee() and liquidate() ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 4. [S03] Keeper / incentive alignment
- **Promise:** Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests.
- **Invariant template:** `performUpkeep(); assert(allRequiredStepsExecuted); assert(keeperReward <= gasSpent * maxRate);`
- **How it typically breaks:** Keepers skip steps, fail requests to collect fees, or are under-compensated.
- **Findings:** 7 (High 0, Medium 7); median n_finders 2.0; crowd-miss 0.75; 3 with unknown finder count
- **Tool hint:** manual-review
- **Root-cause variants seen:** boosted rewards not earned; extra rewards not updated; no fee claim function; no reward claim function; tier count always increases; tier odds wrong
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-12 (Medium, n_finders=1): The tier odds in TieredLiquidityDistributor are incorrect ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya M-01 (Medium, n_finders=2): Contract does not earn any boosted position rewards in Maverick Connector ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-49 (Medium, n_finders=2): Lack of functionality for claimFees calls to the Aerodrome Pool causes the connector to lose its deserved fees ([source](https://code4rena.com/reports/2024-04-noya))

### 5. [G11] Griefing / DoS resistance
- **Promise:** Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data.
- **Invariant template:** `grief(); assert(victimCanUseCoreFunction);`
- **How it typically breaks:** Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting.
- **Findings:** 8 (High 0, Medium 8); median n_finders 1.5; crowd-miss 1.0; 6 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** 1 wei donation DoS; deposit queue flooded; dust donation DoS; permit DoS; tiers kept active by DoS; undercollateralised connector DoS TVL; withdrawal DoS; zero-amount withdrawals flood queue
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-15 (Medium, n_finders=1): Tiers can be maintained active to give unfair advantage to user through DoS ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-11 (Medium, n_finders=2): Vault.mintWithPermit() can be DoS’d ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya M-19 (Medium, n_finders=unknown): Attacker can increase the length of withdrawQueue by withdrawing 0 amount of tokens frequently ([source](https://code4rena.com/reports/2024-04-noya))

### 6. [G01] Access control
- **Promise:** Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin).
- **Invariant template:** `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`
- **How it typically breaks:** Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer.
- **Findings:** 7 (High 2, Medium 5); median n_finders 8.5; crowd-miss 0.5; 3 with unknown finder count
- **Tool hint:** manual-review
- **Root-cause variants seen:** anyone mints fee shares; draw manager settable; flash loan contract lacks access control; modifier condition wrong; permit creator only; route modifier wrong; watchers cannot intervene
- **Examples (fewest finders first):**
  - 2024-04-noya M-46 (Medium, n_finders=1): The watchers cannot perform their role and can't do anything to intervene during bridging as stated by the docs ([source](https://code4rena.com/reports/2024-04-noya))
  - 2023-07-pooltogether M-25 (Medium, n_finders=2): depositWithPermit and mintWithPermit are allowed to be called by the permit creator only ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-06 (Medium, n_finders=15): drawManager can be set to a malicious address ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 7. [G04] Input / boundary validation
- **Promise:** Inputs, limits and boundary values (zero, max, caps) are validated as specified.
- **Invariant template:** `callWithBoundary(); assert(result matches spec);`
- **How it typically breaks:** Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting.
- **Findings:** 5 (High 0, Medium 5); median n_finders 1.0; crowd-miss 1.0; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** blocked when maxLTV 0; deposit limit bypass; maxMint not checked; threshold skipped at max; zero withdrawable assets
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-16 (Medium, n_finders=1): The threshold check for adding of new tiers is skipped when _nextNumberOfTiers is at the maximum amount ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-20 (Medium, n_finders=1): Improper handling of cases when withdrawable assets = 0 ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya M-16 (Medium, n_finders=1): borrowAndSupply() and withdraw() of FraxConnector should not be blocked when maxLTV of the Frax pair is 0 ([source](https://code4rena.com/reports/2024-04-noya))

### 8. [G08] Correct recipient / refunds
- **Promise:** Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable.
- **Invariant template:** `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`
- **How it typically breaks:** Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism.
- **Findings:** 4 (High 2, Medium 2); median n_finders 1.5; crowd-miss 0.75
- **Tool hint:** fuzz
- **Root-cause variants seen:** cannot claim surplus; excess native fee not returned; fees stuck; redeemed tokens sent to wrong place
- **Examples (fewest finders first):**
  - 2024-04-noya H-09 (High, n_finders=1): PrismaConnector are not able to claim surplus collateral in recovery mode ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-61 (Medium, n_finders=1): lzSend() forwards all of the contract balance as the native gas fee but the excess won’t be always returned ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-25 (Medium, n_finders=2): Base tokens accumulated from withdraw fees can’t be transferred to/from the NoyaFeeReceiver and will remain stuck ([source](https://code4rena.com/reports/2024-04-noya))

### 9. [A01] Accounting conservation
- **Promise:** Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value.
- **Invariant template:** `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`
- **How it typically breaks:** A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality.
- **Findings:** 5 (High 1, Medium 4); median n_finders 2.5; crowd-miss 0.5; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** individual vs total TWAB mismatch; output token equals LP token; reserve increase breaks accounting; transfer causes accounting errors; withdrawn amount expected vs actual
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-05 (Medium, n_finders=1): Balance invariant between the individual and total twabs can be broken ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-26 (Medium, n_finders=1): Transfer of Vault tokens can cause accounting errors in other contracts ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether H-08 (High, n_finders=4): Increasing reserves breaks PrizePool accounting ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 10. [X01] Logic / implementation error
- **Promise:** Functions behave as specified: correct variables, keys, ordering, flags and conditions.
- **Invariant template:** `assert(functionOutput == specOutput(inputs));`
- **How it typically breaks:** Wrong variable or key used, swapped parameters, ignored flags, inverted conditions.
- **Findings:** 4 (High 2, Medium 2); median n_finders 1; crowd-miss 0.667; 1 with unknown finder count
- **Tool hint:** manual-review
- **Root-cause variants seen:** assets/shares confusion; canary claim inconsistent; health factor check wrong; queue reset wrong
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-27 (Medium, n_finders=1): Inconsistent behavior for canary claims in the claimer ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya M-63 (Medium, n_finders=1): The check when increasing the minimumHelthFactor in the SiloConnector is wrong because this variable is used differently in this connector ([source](https://code4rena.com/reports/2024-04-noya))
  - 2023-07-pooltogether H-03 (High, n_finders=4): _amountOut is representing assets and shares at the same time in the liquidate function ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 11. [T01] Front-running / MEV
- **Promise:** Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture.
- **Invariant template:** `frontRun(attacker); userTx(); assert(userNotWorseOff);`
- **How it typically breaks:** Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 1.0
- **Tool hint:** fork-test
- **Root-cause variants seen:** deposit between loss report and auction; front-run claim bot; front-run repay underflow
- **Examples (fewest finders first):**
  - 2024-04-noya M-41 (Medium, n_finders=1): A malicious user can front-run Morpho repay with a small repay amount making the transaction revert for underflow, DoSing the repay ([source](https://code4rena.com/reports/2024-04-noya))
  - 2025-05-yearn-ybold H-02 (High, n_finders=2): Attacker can deposit after the keeper reports a loss, but before the collateral auction to steal from other depositors ([source](https://github.com/sherlock-audit/2025-05-yearn-ybold-judging/blob/main/README.md))
  - 2023-07-pooltogether M-24 (Medium, n_finders=2): Claimer.claimPrizes can be front-runned in order to make losses for the claim bot ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 12. [D01] Decimal normalisation
- **Promise:** Amounts and limits are normalised across tokens and chains with different decimals.
- **Invariant template:** `assert(normalise(amount, decimalsA) == normalise(equivalentAmount, decimalsB));`
- **How it typically breaks:** Per-user limits bypassed when the currency has fewer decimals, or valuations wrong across chains.
- **Findings:** 3 (High 1, Medium 2); median n_finders 2; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** decimal assumption; decimal mismatch in health check; decimals differ across chains
- **Examples (fewest finders first):**
  - 2024-04-noya M-58 (Medium, n_finders=1): SNXV3Connector::_getPositionTVL only works for collateral with 18 decimals ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-47 (Medium, n_finders=2): The health factor check in PrismaConnector::adjustTrove will always pass because the ICR in the Primsma protocol has 20 decimals ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya H-02 (High, n_finders=3): Base tokens like USDT, USDC having different decimals on different chains can have their TVL updated incorrectly ([source](https://code4rena.com/reports/2024-04-noya))

### 13. [X05] Standard compliance
- **Promise:** Contracts comply with the token/vault standards they claim (ERC-20/721/4626/4494).
- **Invariant template:** `run ERC-4626 property tests;`
- **How it typically breaks:** Preview/max functions wrong, metadata non-compliance, decimals misreported.
- **Findings:** 5 (High 0, Medium 5); median n_finders 2; crowd-miss 1.0; 4 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** ERC4626 core functions wrong; ERC4626 non-compliance; ERC4626 preview non-compliance; max functions wrong; totalAssets reverts
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-23 (Medium, n_finders=2): Vault does not conform to ERC4626 ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya M-05 (Medium, n_finders=unknown): AccountingManager contract’s previewDeposit , previewMint , previewWithdraw , and previewRedeem functions are not compliant with EIP-4626 standard ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-06 (Medium, n_finders=unknown): maxDeposit , maxMint , maxWithdraw , and maxRedeem functions do not return 0 when they should ([source](https://code4rena.com/reports/2024-04-noya))

### 14. [T03] Time / block semantics
- **Promise:** Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s.
- **Invariant template:** `warpToBoundary(); assert(state matches spec);`
- **How it typically breaks:** Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps.
- **Findings:** 3 (High 0, Medium 3); median n_finders 1; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** TWAB bounds unsafe; current round included; observation manipulation
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-13 (Medium, n_finders=1): Users can manipulate the observation creation ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-21 (Medium, n_finders=1): Vault contribution calculations wrongly include the current round when claiming prizes ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-03 (Medium, n_finders=2): TwabLib::getTwabBetween can return inaccurate balances if _startTime and _endTime aren’t safely bound ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 15. [G09] Non-standard token / external failure handling
- **Promise:** Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users.
- **Invariant template:** `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`
- **How it typically breaks:** Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops.
- **Findings:** 4 (High 1, Medium 3); median n_finders 3; crowd-miss 1.0; 3 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** blacklisted user blocks withdrawals; fee-on-transfer breaks accounting; killed external pool blocks close; rebasing token funds stuck
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-01 (Medium, n_finders=3): If the underlying asset is a fee on transfer token, it could break the internal accounting of the vault ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya H-04 (High, n_finders=unknown): executeWithdraw may be blocked if any of the users are blacklisted from the baseToken ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-03 (Medium, n_finders=unknown): Noya is not compatible with tokens whose balance changes outside of transfers, causing funds to get stuck in the contract ([source](https://code4rena.com/reports/2024-04-noya))

### 16. [O04] Oracle correctness
- **Promise:** The price used is for the correct asset, route and decimals.
- **Invariant template:** `assert(price(asset) == referencePrice(asset) within tolerance);`
- **How it typically breaks:** Wrong feed asset (BTC vs WBTC), wrong multi-hop route, missing oracle for a token.
- **Findings:** 3 (High 2, Medium 1); median n_finders 2; crowd-miss 1.0; 2 with unknown finder count
- **Tool hint:** manual-review
- **Root-cause variants seen:** multi-token route wrong; no oracle for token; wrong oracle path
- **Examples (fewest finders first):**
  - 2024-04-noya H-01 (High, n_finders=2): Value of asset token can be incorrect when usage of ETH/USD Chainlink oracle is needed ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya H-03 (High, n_finders=unknown): NoyaValueOracle.getValue returns an incorrect price when a multi-token route is used ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-36 (Medium, n_finders=unknown): veMav token in MaverickConnector does NOT have an existing oracle, so staking Mav would always lead to DoS for TVL calculation ([source](https://code4rena.com/reports/2024-04-noya))

### 17. [G02] No third-party interference
- **Promise:** Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings.
- **Invariant template:** `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`
- **How it typically breaks:** Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce.
- **Findings:** 3 (High 2, Medium 1); median n_finders 10; crowd-miss 0.333
- **Tool hint:** fuzz
- **Root-cause variants seen:** forced removal of delegation; steal others' deposits; winner hooks abused
- **Examples (fewest finders first):**
  - 2023-07-pooltogether H-02 (High, n_finders=2): A malicious user can steal other user’s deposits from Vault.sol ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether H-05 (High, n_finders=10): Delegated amounts can be forcefully removed from anyone in the TwabController ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-02 (Medium, n_finders=11): Unintended or malicious use of prize winners’ hooks ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 18. [A05] Exchange-rate / backing monotonicity
- **Promise:** The share or exchange rate reflects real backing and moves only with real yield or loss; it cannot be pushed the wrong way and wrappers stay 1:1.
- **Invariant template:** `uint256 r0 = exchangeRate(); accrueYield(); assert(exchangeRate() >= r0); assert(backing >= totalClaims);`
- **How it typically breaks:** Rate capped or computed with wrong units, free swaps, or backing drained by discounts.
- **Findings:** 2 (High 1, Medium 1); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** exchange rate cannot increase; lossy strategy under-collateralises
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-18 (Medium, n_finders=1): The exchange rate change in the case of Lossy Strategy will cause the Vault to be under-collateralized for generic ERC4626 Yield Vaults ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether H-01 (High, n_finders=2): The _currentExchangeRate of the Vault contract can’t increase and will always be lower than or equal to _assetUnit ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 19. [R06] No stranded entitlements
- **Promise:** Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends.
- **Invariant template:** `uint256 e = earned(user); trigger(killGauge | merge | emergencyWithdraw | underfund); assert(claimable(user) >= e);`
- **How it typically breaks:** Killing a gauge zeroes unclaimed rewards, merging lock NFTs drops rewards, or claims are capped by an underfunded balance.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** fuzz
- **Root-cause variants seen:** claim prize wrong; high prizes unclaimed
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-10 (Medium, n_finders=1): PrizePool -> Winners wouldn’t be able to claim prize correctly in claimPrize function ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-09 (Medium, n_finders=2): High Prizes might not be claimed ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 20. [X03] Arithmetic safety
- **Promise:** Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions).
- **Invariant template:** `use extreme values; assert(no revert from overflow && result correct);`
- **How it typically breaks:** Silent overflow in reserves, underflow locking deposits, unsafe uint128 casts, compiler bugs.
- **Findings:** 2 (High 0, Medium 2); median n_finders 1.5; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** missing unchecked blocks DoS; silent overflow
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-19 (Medium, n_finders=1): Silent overflow could alter computation when calculating the vaultPortion in the PrizePool contract ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2024-04-noya M-60 (Medium, n_finders=2): FullMath library is missing unchecked blocks, leading to DOS protocol’s TVL and UniswapValueOracle ([source](https://code4rena.com/reports/2024-04-noya))

### 21. [A02] Share-price / inflation
- **Promise:** No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for.
- **Invariant template:** `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`
- **How it typically breaks:** Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds.
- **Findings:** 2 (High 1, Medium 1); median n_finders 1; crowd-miss 1.0; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** first depositor inflation; first depositor loss
- **Examples (fewest finders first):**
  - 2025-05-yearn-ybold H-01 (High, n_finders=1): A malicious attacker can steal 25% of the funds of the first depositor in a strategy ([source](https://github.com/sherlock-audit/2025-05-yearn-ybold-judging/blob/main/README.md))
  - 2024-04-noya M-10 (Medium, n_finders=unknown): First depositor can make subsequent depositor lose all of her or his deposit ([source](https://code4rena.com/reports/2024-04-noya))

### 22. [G05] No locked funds
- **Promise:** Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them.
- **Invariant template:** `deposit(user); skip(unlock); assert(canWithdraw(user));`
- **How it typically breaks:** Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds.
- **Findings:** 2 (High 1, Medium 1); median n_finders 4.5; crowd-miss 0.5
- **Tool hint:** fuzz
- **Root-cause variants seen:** admin dust threshold locks funds; reset delegation loses funds
- **Examples (fewest finders first):**
  - 2025-05-yearn-ybold M-01 (Medium, n_finders=1): No maximum on `dustThreshold` allows management to lock user funds ([source](https://github.com/sherlock-audit/2025-05-yearn-ybold-judging/blob/main/README.md))
  - 2023-07-pooltogether H-06 (High, n_finders=8): Resetting delegation will result in user funds being lost forever ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 23. [O01] Oracle freshness
- **Promise:** Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.
- **Invariant template:** `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow.
- **Findings:** 3 (High 0, Medium 3); median n_finders n/a; crowd-miss n/a; 3 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** shared heartbeat; stale price
- **Examples (fewest finders first):**
  - 2024-04-noya M-07 (Medium, n_finders=unknown): Stale price can be used in getValueFromChainlinkFeed function ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-31 (Medium, n_finders=unknown): Improper price validation in CompoundConnector.sol will lead to stale prices being used ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-42 (Medium, n_finders=unknown): Using the same heartbeat for multiple price feeds ([source](https://code4rena.com/reports/2024-04-noya))

### 24. [G03] Slippage protection
- **Promise:** User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path.
- **Invariant template:** `setMinOut(m); swap(); assert(received >= m);`
- **How it typically breaks:** Missing or ignored slippage parameter, or slippage skipped when a related swap fails.
- **Findings:** 3 (High 0, Medium 3); median n_finders n/a; crowd-miss n/a; 3 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** no slippage; no slippage on withdraw
- **Examples (fewest finders first):**
  - 2024-04-noya M-08 (Medium, n_finders=unknown): Lack of Slippage Controls in retrieveTokensForWithdraw Function ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-37 (Medium, n_finders=unknown): PendleConnector.sol::supply doesn’t pass a valid slippance protection min ([source](https://code4rena.com/reports/2024-04-noya))
  - 2024-04-noya M-38 (Medium, n_finders=unknown): PendlingConnector::depositIntoMarket() PendlingConnector::burnLP() and are missing slippage control parameters ([source](https://code4rena.com/reports/2024-04-noya))

### 25. [X04] Compiler / low-level
- **Promise:** Inline assembly and low-level code are free of known compiler bugs.
- **Invariant template:** `compile with fixed compiler; assert(behaviour correct);`
- **How it typically breaks:** Optimizer bugs in assembly.
- **Findings:** 1 (High 0, Medium 1); median n_finders 3; crowd-miss 1.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** library inconsistent pow
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-07 (Medium, n_finders=3): In important libraries of PoolTogether, the pow() function of PRBMath is used, which exhibits inconsistent return values ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 26. [P01] Precision / rounding
- **Promise:** Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks.
- **Invariant template:** `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`
- **How it typically breaks:** Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks.
- **Findings:** 1 (High 0, Medium 1); median n_finders 1; crowd-miss 1.0
- **Tool hint:** symbolic
- **Root-cause variants seen:** precision loss under-collateralises
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-22 (Medium, n_finders=1): Loss of precision leads to under-collateralized ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 27. [G12] Initialisation / deployment / upgrades
- **Promise:** Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions.
- **Invariant template:** `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`
- **How it typically breaks:** Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses.
- **Findings:** 2 (High 0, Medium 2); median n_finders 9.5; crowd-miss 0.0
- **Tool hint:** manual-review
- **Root-cause variants seen:** CREATE1 front-run deployment; non-authentic dependencies
- **Examples (fewest finders first):**
  - 2023-07-pooltogether M-08 (Medium, n_finders=5): An attacker can front-run deployVault to deploy at the same address ([source](https://code4rena.com/reports/2023-07-pooltogether))
  - 2023-07-pooltogether M-17 (Medium, n_finders=14): VaultFactory allows deployment of vaults with non-authentic TwabController and PrizePool ([source](https://code4rena.com/reports/2023-07-pooltogether))

### 28. [F03] Fee minting robustness
- **Promise:** Fee shares owed to the protocol can be minted whenever owed, including after small TVL drops or bad debt.
- **Invariant template:** `mintFeeShares(); assert(success);`
- **How it typically breaks:** Tiny TVL drops or bad debt block fee minting.
- **Findings:** 1 (High 0, Medium 1); median n_finders n/a; crowd-miss n/a; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** fee shares blocked by tiny TVL drop
- **Examples (fewest finders first):**
  - 2024-04-noya M-04 (Medium, n_finders=unknown): performanceFeeReceiver cannot mint any performance fee shares even if TVL is dropped by only a very tiny amount ([source](https://code4rena.com/reports/2024-04-noya))

### 29. [G13] Signatures / replay
- **Promise:** Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed.
- **Invariant template:** `useSignature(sig); try useSignature(sig) { assert(false); } catch {}`
- **How it typically breaks:** Missing nonce/chain id, hash omits fields (e.g. fee), or EIP-712 domain wrong.
- **Findings:** 1 (High 0, Medium 1); median n_finders n/a; crowd-miss n/a; 1 with unknown finder count
- **Tool hint:** manual-review
- **Root-cause variants seen:** EIP-712 incorrect
- **Examples (fewest finders first):**
  - 2024-04-noya M-11 (Medium, n_finders=unknown): Keepers does not implement EIP712 correctly on multiple occasions ([source](https://code4rena.com/reports/2024-04-noya))

### 30. [O02] Oracle bounds
- **Promise:** Oracle prices are validated against aggregator min/max bounds and invalid values.
- **Invariant template:** `setOraclePrice(minAnswer); try price() returns p { assert(false); } catch {}`
- **How it typically breaks:** No minAnswer/maxAnswer check, off-by-one, negative or empty prices.
- **Findings:** 1 (High 0, Medium 1); median n_finders n/a; crowd-miss n/a; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** min/max unchecked
- **Examples (fewest finders first):**
  - 2024-04-noya M-12 (Medium, n_finders=unknown): Chainlink connector doesn’t check for the Min / Max prices returned ([source](https://code4rena.com/reports/2024-04-noya))

### 31. [O03] Oracle manipulation resistance
- **Promise:** Prices cannot be manipulated within a transaction or by choosing among observations (no spot-price reliance).
- **Invariant template:** `uint256 p0 = price(); manipulateSpot(); assert(price() within tolerance of p0);`
- **How it typically breaks:** Spot price or slot0 used, oracle observations rewound, or LP-derived prices manipulated.
- **Findings:** 1 (High 0, Medium 1); median n_finders n/a; crowd-miss n/a; 1 with unknown finder count
- **Tool hint:** fork-test
- **Root-cause variants seen:** connector TVL manipulable
- **Examples (fewest finders first):**
  - 2024-04-noya M-48 (Medium, n_finders=unknown): Camelot and Aerodrome Connector TVL susceptible to manipulation attack ([source](https://code4rena.com/reports/2024-04-noya))

### 32. [L06] Debt integrity
- **Promise:** Debt can only be reduced by real repayment; positions cannot switch into modes or states that make debt unpayable or unliquidatable.
- **Invariant template:** `uint256 d0 = debt(user); action(); assert(debt(user) >= d0 - repaid);`
- **How it typically breaks:** Debt erased for free, mode changes disabling repayment, or borrowers escaping liquidation through side paths.
- **Findings:** 1 (High 0, Medium 1); median n_finders n/a; crowd-miss n/a; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** repay blocked by solvency check
- **Examples (fewest finders first):**
  - 2024-04-noya M-52 (Medium, n_finders=unknown): Some connectors prevent repayment of a borrow position if it doesn’t leave the connector solvent or above minimumHealthFactor ([source](https://code4rena.com/reports/2024-04-noya))

### 33. [S04] Accrue before change
- **Promise:** Pending rewards, fees or interest are accrued/settled before any parameter change or dependent check.
- **Invariant template:** `accrue(); changeParam(); // ghost: assert(pendingBefore == settledBeforeChange)`
- **How it typically breaks:** Fee or IRM parameter changes, or liquidation checks, happen before pending amounts are updated.
- **Findings:** 1 (High 0, Medium 1); median n_finders n/a; crowd-miss n/a; 1 with unknown finder count
- **Tool hint:** fuzz
- **Root-cause variants seen:** fee change without collecting
- **Examples (fewest finders first):**
  - 2024-04-noya M-53 (Medium, n_finders=unknown): setFees doesn’t collect previous fees before changing fee values ([source](https://code4rena.com/reports/2024-04-noya))
