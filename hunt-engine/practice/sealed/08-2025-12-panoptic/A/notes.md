# Reviewer A (value flows) - notes

Setup: tests deploy a real local Uniswap V4 PoolManager, the real SFPM V4, RiskEngine(1e7, 1e7, 0, 0) (README args),
and a pool via the real PanopticFactoryV4. No mocks of core contracts, no vm.store. Base: test/BaseA.sol.
Tooling: `forge test` from workspace/ fails with "the RPC URL is empty" (foundry.toml has `eth_rpc_url = ""`; the
stage-2 logs show the same error). I ran the tests from a scratchpad mirror (symlinks to contracts/, lib/, test/,
remappings.txt; foundry.toml copied without `eth_rpc_url` and `[rpc_endpoints]`). With forge 1.10 `--match-path`
must be `'*/review/A/*'` there (paths resolve to absolute). Test copies are in workspace/test/foundry/review/A/.
I did not recall or use any results of this contest; nothing below comes from memory of its findings.

- A-03: interest accrued = s_assetsInAMM * rate (shorts only), paid = sum netBorrows (shorts - longs). Any account with long legs makes the bucket permanently larger than collectable; 4.0e15 wei stuck after 30 days in the test, last LP short by 3.9e15. Control (no longs) leaves 0. Not in README known issues, NM audit or V12 list.
- A-02: builder path transfers 65% + 25% and burns nothing; 10% of commission is never taken. Builder code in the test is a CREATE2 salt mined with `cast create2 --starts-with 00000000 --deployer 0x0` (95 s) so it survives A-01.
- A-01: feeRecipient is 128 bits; toUint128 of a 160-bit address reverts -> every realistic builder code reverts dispatch and getRiskParameters.
- A-04: BuilderWallet.init unguarded (K07). Severity bounded by how much a builder wallet holds; under README args builder factory is address(0) so RiskEngine-routed fees cannot reach a deployed wallet anyway (see A-S06), but the wallet/factory code is in scope and the theft is unconditional.
- A-S01: orphan credited shares after long close at a higher share price (test AS01).
- A-S02: wei drift in s_assetsInAMM / netBorrows after open/close (test AS02).
- A-S03: CommissionPaid builder amount uses protocolSplit (code read; split constants checked in AS03).
- A-S04: PREMIUM_FEE = 0; self-settle passes notional 0 so burn commission is 0 there anyway (parameter-dependent bypass).
- A-S05: stray ETH stuck in non-native/V3 CT; multicall msg.value reuse checked: second native deposit reverts unless stray ETH exists.
- A-S06: README args make RiskEngine.collect unreachable (guardian 0) and builder wallets undeployable (factory 0).
- A-S07: borrowIndex 80-bit overflow not masked; ~1.75y at 800% needed.
- A-S08: commission uses pre-settlement share price snapshot; rounding only.
- A-S09: V12 "hasNoDuplicateTokenIds off-by-one" is wrong (calldata .offset is the data start).
- A-S10: transient max-utilization snapshot checked, no value path.
- sound: deposit/mint/withdraw/redeem rounding (deposit/redeem round down, mint/withdraw round up) and allowance decrement are correct; maxWithdraw/maxRedeem cap at s_depositedAssets - 1.
- sound: first-depositor inflation via donate() is not profitable: 1e6 virtual shares capture ~all donated value.
- sound: settleLiquidation positive-bonus mint formula N = Z(Y-T)/(X-Z), mint N-T, re-derived and matches.
- sound: negative-bonus path (V3 pulls tokens from liquidator to pool; V4 settles via unlock with msg.value, surplus refunded) and positive-bonus path refunds msg.value.
- sound: refund() reverts on insufficient refundee balance; getRefundAmounts converts shortages at the TWAP tick (not atomically manipulable).
- sound: V4 unlockCallback in CT and SFPM check msg.sender == poolManager; SFPM V3 callbacks verified via CallbackLib; PP's ERC6909 claims are only burnable by its operators (sfpm, ct0, ct1).
- sound: SFPM V4 rejects a poolKey that does not match tokenId.poolId (WrongUniswapPool); 0-liquidity chunks rejected.
- sound: InteractionHelper.settleAmounts uses the same chunk key as PanopticMath.getChunkKey.
- sound: commission with no builder code burns the full sharesToBurn (A-02 test, first branch).
- sound: similar-patterns.json - DoS/stuck funds (A-01 is the only instance), reward accounting (n/a: no reward tokens), internal accounting drift (A-03, A-S01, A-S02), rounding (A-S02), governance/timelock (n/a), signatures/permits (n/a: none in scope), chain/re-org (n/a), time/epochs (A-S07), overflow/casts (A-01, A-S07), re-entrancy/callbacks (D4, checked), liquidation/bad debt (D3 not proven). lessons.md and recent-hacks.md are empty (0 entries).
- sound: V12/NM known items (transfer with netBorrows, insolvency-branch stale index, delegate/revoke orphan shares, double penalty, masked insolvency in _getMargin) were not re-claimed; none of my claims share their root cause.
