# Hunter checklist: top 30 promises to check first on any new target

Ranked across all protocol types by rank_score (count weighted toward findings with <= 3 finders and High severity). "Crowd-miss" = share of findings found by <= 3 finders. Use the invariant template as the starting point for a fuzz/symbolic property.

| # | Code | Promise to check | Findings | High | Median n_finders | Crowd-miss | Tool |
|---|---|---|---|---|---|---|---|
| 1 | A01 | Internal accounting (balances, shares, debt, reserves) always matches the assets actually held and is updated on every path that moves value. | 34 | 16 | 3 | 0.55 | fuzz |
| 2 | G11 | Attackers cannot block core functions for others through spam, dust, zero-value actions, unbounded arrays, or revert data. | 40 | 9 | 5.5 | 0.44 | fuzz |
| 3 | G01 | Privileged or state-changing actions are callable only by authorised roles, and authorisation uses the direct caller (not tx.origin). | 32 | 10 | 3 | 0.59 | manual-review |
| 4 | G08 | Assets, refunds and outputs go to the intended recipient in the intended amount, and owed amounts remain claimable. | 32 | 9 | 3.5 | 0.50 | fuzz |
| 5 | T03 | Time windows, deadlines, periods, epochs and block-number semantics are handled correctly, including on L2s. | 23 | 4 | 2 | 0.83 | fuzz |
| 6 | G04 | Inputs, limits and boundary values (zero, max, caps) are validated as specified. | 25 | 4 | 2 | 0.75 | fuzz |
| 7 | G09 | Fee-on-transfer, rebasing, callback (ERC777), blacklistable and pausable tokens, and failing external calls, don't break accounting or block users. | 25 | 6 | 3 | 0.59 | fuzz |
| 8 | A06 | Reported TVL and position values include every asset, reward and queued withdrawal the protocol holds, and nothing it does not own. | 25 | 15 | 4 | 0.40 | manual-review |
| 9 | X02 | Integrations with external protocols use current interfaces, correct parameters, and don't assume pegs. | 21 | 4 | 1 | 0.80 | fork-test |
| 10 | O01 | Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour. | 21 | 1 | 2.5 | 0.67 | fuzz |
| 11 | X01 | Functions behave as specified: correct variables, keys, ordering, flags and conditions. | 19 | 7 | 3 | 0.56 | manual-review |
| 12 | P01 | Fixed-point maths keeps precision (multiply before divide) and rounds in the protocol's favour, including for low-decimal tokens and negative ticks. | 19 | 3 | 1 | 0.68 | symbolic |
| 13 | T01 | Users' transactions cannot be front-run or sandwiched into losses, reverts, or unfair reward capture. | 17 | 7 | 2 | 0.71 | fork-test |
| 14 | G03 | User-specified slippage, minimum output and deadlines are enforced on every swap, deposit, withdrawal and exercise path. | 20 | 4 | 5 | 0.41 | fuzz |
| 15 | G02 | Nobody can alter, remove, steal or sell another user's assets, positions, locks or settings. | 17 | 8 | 6 | 0.35 | fuzz |
| 16 | F01 | Fees charged equal the configured fee on every path, and are taken from the right party. | 15 | 3 | 2 | 0.60 | symbolic |
| 17 | B04 | One malicious or stuck message, observer or chain cannot halt the bridge or block other messages. | 10 | 4 | 1 | 0.90 | manual-review |
| 18 | G07 | External calls and token callbacks cannot reenter to break state or guards. | 9 | 7 | 2 | 0.78 | fuzz |
| 19 | S03 | Permissionless upkeep and keeper roles are paid fairly and cannot profit by skipping steps or failing user requests. | 13 | 1 | 2 | 0.70 | manual-review |
| 20 | B03 | Cross-chain messages are delivered to the intended destination with the user's specified payload, sender and gas, and only via whitelisted handlers. | 13 | 6 | 6 | 0.46 | manual-review |
| 21 | R06 | Earned rewards and prizes stay claimable: they are not lost to underfunding, kills, merges, emergency exits or period ends. | 13 | 7 | 4 | 0.39 | fuzz |
| 22 | G06 | Pause states and user restrictions are enforced on every path and don't cause loss of in-flight funds. | 12 | 3 | 3.5 | 0.50 | manual-review |
| 23 | X03 | Arithmetic never overflows, underflows or truncates unexpectedly (including unsafe downcasts and old compiler versions). | 11 | 3 | 2 | 0.64 | symbolic |
| 24 | A02 | No depositor, especially the first, can inflate or deflate the share price so that other depositors receive fewer shares or assets than they paid for. | 12 | 5 | 4 | 0.46 | fuzz |
| 25 | L02 | Every undercollateralised position can be liquidated; neither the borrower nor anyone else can block or delay liquidation. | 12 | 5 | 4 | 0.50 | fuzz |
| 26 | G05 | Users' funds and assets can always be withdrawn or recovered when the rules say they should; nobody can lock them. | 13 | 8 | 10 | 0.23 | fuzz |
| 27 | B01 | Each cross-chain message, transaction or withdrawal is processed at most once. | 9 | 5 | 3 | 0.67 | fuzz |
| 28 | B02 | All inbound cross-chain transactions and events are observed and processed, including internal txs and reorgs. | 8 | 2 | 1.5 | 1.00 | manual-review |
| 29 | G13 | Signatures are bound to the signer, nonce, chain and all relevant fields, follow EIP-712, and cannot be replayed. | 10 | 2 | 2 | 0.67 | manual-review |
| 30 | G12 | Contracts are initialised once and correctly, deployments can't be front-run or squatted, and upgrades preserve state and existing positions. | 14 | 0 | 5 | 0.29 | manual-review |

## Invariant templates

1. **[A01] Accounting conservation**: `assert(trackedTotalAssets == actualTokenBalance(vault) + deployedAssets); // and sum(userBalances) == trackedTotal`  
   Breaks by: A path (repay, merge, re-liquidity, donation, partial transfer) skips or misroutes an accounting update, so recorded totals drift from reality. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, perps/derivatives, stablecoins/CDP, staking/rewards/gauges, vaults/ERC4626/yield)

2. **[G11] Griefing / DoS resistance**: `grief(); assert(victimCanUseCoreFunction);`  
   Breaks by: Dust positions spam NFTs, zero-value deposits block withdrawals, queues flooded, unbounded history arrays, proposal-name squatting. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, governance/voting-escrow, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, staking/rewards/gauges, vaults/ERC4626/yield)

3. **[G01] Access control**: `vm.prank(attacker); try target.privilegedAction() { assert(false); } catch {}`  
   Breaks by: Missing modifiers, wrong modifier conditions, deployer retaining rights, tx.origin checks, or stale permissions after transfer. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, governance/voting-escrow, lending/borrowing, stablecoins/CDP, vaults/ERC4626/yield)

4. **[G08] Correct recipient / refunds**: `action(); assert(recipientBalance increased by expected); assert(contractLeftover == 0);`  
   Breaks by: Refunds to wrong address, unused input not returned, outputs to msg.sender, or no refund mechanism. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, governance/voting-escrow, lending/borrowing, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

5. **[T03] Time / block semantics**: `warpToBoundary(); assert(state matches spec);`  
   Breaks by: Off-by-boundary conditions, block.number on L2, funding timestamp jumps after parameter change, hardcoded timestamps. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, governance/voting-escrow, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

6. **[G04] Input / boundary validation**: `callWithBoundary(); assert(result matches spec);`  
   Breaks by: Threshold skipped at max, caps bypassed, wrong boundary checks, or edge states reverting. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, staking/rewards/gauges, vaults/ERC4626/yield)

7. **[G09] Non-standard token / external failure handling**: `useWeirdToken(); action(); assert(internalAccounting == actualReceived);`  
   Breaks by: Accounting assumes exact transfer amounts, callbacks reenter, or a blacklisted/paused token blocks withdrawals or rental stops. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

8. **[A06] TVL completeness**: `assert(reportedTVL() == sumOverPositions(realValue(position)) + idleBalances + queuedWithdrawals + unclaimedRewards);`  
   Breaks by: A connector omits unclaimed rewards, queued withdrawals or staked LP, double counts shared liquidity, or uses the wrong connector. (seen in: liquid staking/restaking, perps/derivatives, vaults/ERC4626/yield)

9. **[X02] External integration**: `integrate(); assert(success && result matches spec);`  
   Breaks by: Obsolete staking assumptions, wrong router methods, chain-specific differences, assumed 1:1 pegs. (seen in: AMM/DEX & concentrated liquidity, bridges/cross-chain, lending/borrowing, stablecoins/CDP, vaults/ERC4626/yield)

10. **[O01] Oracle freshness**: `setOracleTimestamp(now - staleWindow - 1); try price() returns p { assert(false); } catch {}`  
   Breaks by: Stale thresholds wrong or constant, sequencer checks mis-implemented, future timestamps causing underflow. (seen in: AMM/DEX & concentrated liquidity, bridges/cross-chain, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

11. **[X01] Logic / implementation error**: `assert(functionOutput == specOutput(inputs));`  
   Breaks by: Wrong variable or key used, swapped parameters, ignored flags, inverted conditions. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

12. **[P01] Precision / rounding**: `assert(computedValue >= exactValue) // when rounding must favour protocol; or |computed - exact| <= 1 unit`  
   Breaks by: Division before multiplication, rounding down in the user's favour, fees rounding to zero, or wrong rounding for negative ticks. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, staking/rewards/gauges, vaults/ERC4626/yield)

13. **[T01] Front-running / MEV**: `frontRun(attacker); userTx(); assert(userNotWorseOff);`  
   Breaks by: Front-running withdrawals, challenge deleveraging, reward updates, or deposits between a loss report and settlement. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, governance/voting-escrow, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

14. **[G03] Slippage protection**: `setMinOut(m); swap(); assert(received >= m);`  
   Breaks by: Missing or ignored slippage parameter, or slippage skipped when a related swap fails. (seen in: AMM/DEX & concentrated liquidity, bridges/cross-chain, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

15. **[G02] No third-party interference**: `uint256 a = userAssets(victim); attackerAction(); assert(userAssets(victim) >= a);`  
   Breaks by: Anyone removes another's collateral or delegation, changes another's lock duration, or manipulates another's nonce. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

16. **[F01] Fee correctness**: `uint256 f0 = feeBalance(); trade(x); assert(feeBalance() - f0 == expectedFee(x, configuredFee));`  
   Breaks by: Fees skipped on some paths (new positions, replacement), double-charged, or taken from the wrong address. (seen in: NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, perps/derivatives)

17. **[B04] Cross-chain liveness**: `injectBadMessage(); assert(otherMessagesProcessed);`  
   Breaks by: Unbroadcastable outbound tx blocks queue, observer spam, nonce voter broken. (seen in: bridges/cross-chain)

18. **[G07] Reentrancy**: `Use a reentrant token/attacker; assert(invariant holds after reentry attempt);`  
   Breaks by: Reentrancy through receive(), callbacks, or uninitialised pools; or reentrancy guards blocking legitimate ETH receipts. (seen in: NFT/marketplace/launchpad, bridges/cross-chain, governance/voting-escrow, lending/borrowing, liquid staking/restaking, perps/derivatives)

19. **[S03] Keeper / incentive alignment**: `performUpkeep(); assert(allRequiredStepsExecuted); assert(keeperReward <= gasSpent * maxRate);`  
   Breaks by: Keepers skip steps, fail requests to collect fees, or are under-compensated. (seen in: AMM/DEX & concentrated liquidity, lending/borrowing, perps/derivatives, vaults/ERC4626/yield)

20. **[B03] Message delivery integrity**: `send(msg); assert(deliveredPayload == msg.payload && deliveredSender == msg.sender);`  
   Breaks by: User message or gas limit ignored, wrong sender, invalid token/handler, or callbacks manipulated. (seen in: bridges/cross-chain)

21. **[R06] No stranded entitlements**: `uint256 e = earned(user); trigger(killGauge | merge | emergencyWithdraw | underfund); assert(claimable(user) >= e);`  
   Breaks by: Killing a gauge zeroes unclaimed rewards, merging lock NFTs drops rewards, or claims are capped by an underfunded balance. (seen in: AMM/DEX & concentrated liquidity, lending/borrowing, perps/derivatives, staking/rewards/gauges, vaults/ERC4626/yield)

22. **[G06] Pause / restriction enforcement**: `pause(); try action() { assert(false); } catch {}`  
   Breaks by: Pause not checked in some functions, alternative entry points bypass pause, or restrictions bypassed via approvals. (seen in: NFT/marketplace/launchpad, bridges/cross-chain, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP)

23. **[X03] Arithmetic safety**: `use extreme values; assert(no revert from overflow && result correct);`  
   Breaks by: Silent overflow in reserves, underflow locking deposits, unsafe uint128 casts, compiler bugs. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, lending/borrowing, perps/derivatives, vaults/ERC4626/yield)

24. **[A02] Share-price / inflation**: `uint256 s = vault.previewDeposit(x); doDeposit(attacker, donation); assert(vault.previewDeposit(x) >= s - tol); // victim shares not diluted`  
   Breaks by: Donation or reward compounding to an empty or near-empty vault inflates assets per share; rounding then steals the next depositor's funds. (seen in: AMM/DEX & concentrated liquidity, lending/borrowing, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

25. **[L02] Liquidation liveness**: `makeUnhealthy(user); assert(canLiquidate(user));`  
   Breaks by: Dust repayments or 1-wei liquidations front-run the liquidator, blacklisted recipients, sole-borrower edge cases, or minimum deposits delay liquidation. (seen in: AMM/DEX & concentrated liquidity, lending/borrowing, perps/derivatives, stablecoins/CDP)

26. **[G05] No locked funds**: `deposit(user); skip(unlock); assert(canWithdraw(user));`  
   Breaks by: Locks extended by others, slashing locking ETH, NFTs locked in recovery, or admin thresholds set to lock funds. (seen in: AMM/DEX & concentrated liquidity, NFT/marketplace/launchpad, governance/voting-escrow, liquid staking/restaking, perps/derivatives, stablecoins/CDP, vaults/ERC4626/yield)

27. **[B01] Cross-chain replay protection**: `process(msg); try process(msg) { assert(false); } catch {}`  
   Breaks by: Processed messages resubmitted, duplicate validator signatures counted, executed txs re-added, or confirmation races. (seen in: bridges/cross-chain, liquid staking/restaking)

28. **[B02] Inbound observation completeness**: `emitInbound(); assert(processed);`  
   Breaks by: Internal txs not observed, multiple events in one tx mishandled, reorgs, or fake events blocking processing. (seen in: bridges/cross-chain)

29. **[G13] Signatures / replay**: `useSignature(sig); try useSignature(sig) { assert(false); } catch {}`  
   Breaks by: Missing nonce/chain id, hash omits fields (e.g. fee), or EIP-712 domain wrong. (seen in: NFT/marketplace/launchpad, bridges/cross-chain, perps/derivatives, vaults/ERC4626/yield)

30. **[G12] Initialisation / deployment / upgrades**: `initialize(); try initialize() { assert(false); } catch {}; assert(statePreservedAfterUpgrade);`  
   Breaks by: Wrong initializer modifier, CREATE1 front-running, upgrades losing state, or predictable addresses. (seen in: NFT/marketplace/launchpad, bridges/cross-chain, governance/voting-escrow, stablecoins/CDP, staking/rewards/gauges, vaults/ERC4626/yield)

## K07 (v1.3): every callback and hook entry point checks its caller
- List every external function meant to be called by ONE specific contract (hooks, flash/swap callbacks, receivers).
- Compare the caller check across siblings. One without it is a finding candidate.
- Prove it with a direct call from an outsider. Report it even if the gain looks small: say what the direct call makes
  happen. Do not drop it as "nothing to gain" (Wildcat 2024-08 M-08 was paid as Medium).

## D01 (v3, 9 Dec 2026): outside dependencies return what the code assumes
- List every external system the code calls or reads: precompiles, oracles, bridges, tokens, other protocols, system
  programs or modules.
- For each, write what the code ASSUMES it returns (units, decimals, fields, sign, freshness, empty or failed response).
- Check it against the dependency's real source or documentation: the repo's `lib/` or vendored docs first, the
  dependency's public docs second (for a practice run, fetched by the operator before the run into `deps-docs/`).
- An assumption that cannot be checked is itself a lead. Monetrix 2026-04 M-01 (paid Medium, 37 finders): the code
  decoded the 0x811 precompile as supply-only, but it also carries borrow fields; we never checked and missed it.
