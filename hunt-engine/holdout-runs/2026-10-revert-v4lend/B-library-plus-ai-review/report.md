# hunt-engine report

- Target: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-engine/targets/2026-10-revert-v4lend-hunt` @ `5bfc01f04f17d774020f99aeeacfa936aeaaa981`
- Run: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-engine/runs/holdout-v4lend-B-20261208-154545`  (generated 2026-12-08T19:44:37+00:00)
- Protocol types: amm, vault, lending
- Promises from: /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-library/promises.json
- Harness: **ai** (18 properties: property_A01_escrow_covers_claimable, property_A01_lease_escrow_solvent, property_A01_vault_balance_plus_debt_covers_lent, property_A02_lend_rate_monotone, property_A03_one_record_per_position, property_A06_totalAssets_backed, property_G01_admin_only, property_G04_global_caps, property_G08_payouts_exact, property_G11_gas_and_zero_actions, property_L01_borrow_keeps_health, property_L02_healthy_not_liquidated, property_L02_unhealthy_liquidatable, property_L06_debt_only_reduced_by_payment, property_O01_guard_open_valuation_succeeds, property_O01_stale_price_rejected, property_X03_loan_debts_sum_le_global, property_lease_min_rent_le_balance)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 35.5 |
| stage1 | 50.5 |
| stage2-harness | 101.3 |
| stage2 | 965.6 |
| stage3 | 461.3 |
| stage4 | 0.0 |
| new-stages | 102.5 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | 1 | 434.9 | 3 | 3 | {"calls": 1339800} |
| stage2 | medusa | short | 6 | 6.7 | 0 | 0 | {"calls": null} |
| stage2 | echidna | short | 1 | 439.4 | 1 | 1 |  |
| stage2 | foundry-invariant | long | 1 | 414.2 | 3 | 3 | {"calls": 2368400} |
| stage2 | medusa | long | 6 | 5.8 | 0 | 0 | {"calls": null} |
| stage2 | echidna | long | 1 | 523.3 | 1 | 1 |  |
| stage2 | ityfuzz | invariant | off-by-default | None | 0 | 0 | {"note": "enable with --enable-tool ityfuzz"} |
| stage3 | forge-symbolic |  | off-by-default | None | 0 | 0 | {"note": "enable with --enable-tool forge-symbolic"} |
| stage3 | halmos |  | timeout | 421.4 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | 0 | 179.0 | 0 | 0 | {"verified": 2, "unknown": 0} |
| stage3 | certora |  | skipped | None | 0 | 0 | {"reason": "open-source CertoraProver not built locally (install/certora.sh); cloud mode needs a paid/registered CERTORAKEY - not used"} |
| stage3 | forge-mutate |  | 1 | 39.9 | 0 | 0 | {"counts": {"skipped": 1}} |
| stage1 | slither | static | ok | 20.8 | 336 | - | |
| stage1 | aderyn | static | ok | 4.2 | 436 | - | |
| stage1 | wake | static | rc=1 (no json report) | 2.3 | 0 | - | |
| stage1 | moneymap | static | ok | 19.8 | 84 | - | |

## Invariant breaks (3)

### #1 [PROVEN] Invariant broken: property_A03_one_record_per_position (promise A03: Moving, splitting, merging or memorialising a position keeps exactly one correct record of it (amount, index, deposit time).)  (score 200)
- found by: foundry-invariant(short), echidna(short), foundry-invariant(long), echidna(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_01_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_04_echidna.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_05_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_08_echidna.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_A03_one_record_per_position] invariant_property_A03_one_record_per_position
	[Sequence] (original: 109, shrunk: 3)
		sender=0xf92C279b1bEC1F1Dc1Af8A75c4185274261789C0 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_switchActor(uint256) args=[8]
		sender=0xc85d176370C6025Cb5674CDffD986AAb3F93EBB4 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=vault_create(uint256) args=[0]
		sender=0x00000000000000000000000000000c0FfEe00000 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=vault_transferLoan(uint256,uint256) args=[0, 1811306253659 [1.811e12]]


```

### #2 [PROVEN] Invariant broken: property_G04_global_caps (promise G04: Inputs, limits and boundary values (zero, max, caps) are validated as specified.)  (score 200)
- found by: foundry-invariant(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_02_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_06_foundry.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_G04_global_caps] invariant_property_G04_global_caps
	[Sequence] (original: 141, shrunk: 10)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=hunt_switchActor(uint256) args=[8]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,int24,int24) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=vault_create(uint256) args=[0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,int24,int24) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,int24,int24) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0
```

### #3 [PROVEN] Invariant broken: property_O01_stale_price_rejected (promise O01: Prices used by the protocol are fresh: staleness, heartbeat and sequencer checks match each feed's real behaviour.)  (score 200)
- found by: foundry-invariant(short), foundry-invariant(long)
- severity hint: High/Medium candidate (money invariant)
- repro: `test/recon/Repro_03_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_07_foundry.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_O01_stale_price_rejected] invariant_property_O01_stale_price_rejected
	[Sequence] (original: 224, shrunk: 4)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=feed_setPrice(uint256) args=[116499202412289632857487858199 [1.164e29]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=market_arbToFeed() args=[]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=admin_oracle_swapFeed(uint256) args=[9334066 [9.334e6]]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=oracle_probeStale(uint256) args=[0]

CryticToFoundry invariants: 3/18 invariants broken
[PASS] invariant_property_A01_escrow_covers_claimable
[PASS] invariant_property_A01_lease_escrow_solvent
[PASS] invariant_property_A01_vault_balance_plus_debt_covers_lent
[PASS] invariant_property_A02_len
```


## New detection stages (enabled: shadow_ledger, fork_diff, untested_money, time_adversary)

| stage | leads | ran ok / tools | seconds | note |
|---|---|---|---|---|
| fork_diff | 1 | null | None |  |
| shadow_ledger | 0 | null | None | no AI shadow model (<harness-dir>/shadow/*.sol) - write one from docs only to enable this stage |
| time_adversary | 7 | true | 102.3 |  |
| untested_money | 0 | null | 96.9 |  |

| rank | score | stage | money map | promises | lead |
|---|---|---|---|---|---|
| 10 | 20.5 | fork_diff | yes |  | [fork_diff] FlashloanLiquidator.uniswapV3FlashCallback: 1 changed math line(s) vs v3-periphery/contracts/examples/PairFlash.sol (modified) |
| 137 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_boundary_P0: property_A03_one_record_per_position broken at phase 'boundary-1s' |
| 138 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_boundary_P1: property_A03_one_record_per_position broken at phase 'boundary-1s' |
| 139 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_longGap_P0: property_A03_one_record_per_position broken at phase 'after-long-gap' |
| 140 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_longGap_P1: property_A03_one_record_per_position broken at phase 'after-long-gap' |
| 141 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_skipPeriods_P0: property_A03_one_record_per_position broken at phase 'before-skip' |
| 142 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_skipPeriods_P1: property_A03_one_record_per_position broken at phase 'before-skip' |
| 143 | 15.0 | time_adversary | no | A,0,3 | [time_adversary] testFuzz_twiceInBlock: property_A03_one_record_per_position broken at phase 'twice-same-block' |

## Static leads (top 40 of 661 unique in-scope, 0 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 4 | 25 | High | slither | src/automators/AutoLend.sol:143 | reentrancy-balance: Reentrancy in AutoLend.deposit(AutoLend.DepositParams) (src/automators/AutoLend.sol#143-225): |
| 5 | 25 | High | slither | src/hook/HookAuctionController.sol:276 | reentrancy-balance: Reentrancy in HookAuctionController.bidNext(PoolKey,address,uint256) (src/hook/HookAuctionController.sol#276-324): |
| 6 | 25 | High | slither | src/hook/RevertHookAutoLendActions.sol:304 | reentrancy-balance: Reentrancy in RevertHookAutoLendActions.autoLendDeposit(PoolKey,uint256,bool) (src/hook/RevertHookAutoLendActions.sol#30 |
| 7 | 25 | High | slither | src/hook/HookLeaseController.sol:1173 | reentrancy-balance: Reentrancy in HookLeaseController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookLeaseController.sol#1173-1190): |
| 8 | 25 | High | slither | src/hook/HookAuctionController.sol:1066 | reentrancy-balance: Reentrancy in HookAuctionController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookAuctionController.sol#1066-10 |
| 9 | 25 | High | slither | src/automators/AutoLend.sol:143 | reentrancy-eth: Reentrancy in AutoLend.deposit(AutoLend.DepositParams) (src/automators/AutoLend.sol#143-225): |
| 11 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:304 | reentrancy-no-eth: Reentrancy in RevertHookAutoLendActions.autoLendDeposit(PoolKey,uint256,bool) (src/hook/RevertHookAutoLendActions.sol#304 |
| 12 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:41 | reentrancy-no-eth: Reentrancy in RevertHookPositionActions.autoExit(PoolKey,uint256,bool) (src/hook/RevertHookPositionActions.sol#41-95): |
| 13 | 18 | Medium | slither | src/hook/HookLeaseController.sol:435 | reentrancy-no-eth: Reentrancy in HookLeaseController.exitLease(PoolKey) (src/hook/HookLeaseController.sol#435-452): |
| 14 | 18 | Medium | slither | src/vault/V4Vault.sol:908 | reentrancy-no-eth: Reentrancy in V4Vault.liquidate(IVault.LiquidateParams) (src/vault/V4Vault.sol#908-990): |
| 15 | 18 | Medium | slither | src/vault/V4Vault.sol:669 | reentrancy-no-eth: Reentrancy in V4Vault.transform(uint256,address,bytes) (src/vault/V4Vault.sol#669-746): |
| 16 | 18 | Medium | slither | src/automators/AutoLend.sol:368 | reentrancy-no-eth: Reentrancy in AutoLend.forceExit(uint256) (src/automators/AutoLend.sol#368-421): |
| 17 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:271 | reentrancy-no-eth: Reentrancy in RevertHookAutoLendActions.autoLendForceExit(uint256) (src/hook/RevertHookAutoLendActions.sol#271-298): |
| 18 | 18 | Medium | slither | src/hook/HookLeaseController.sol:313 | reentrancy-no-eth: Reentrancy in HookLeaseController.buyout(PoolKey,address,uint256,uint256) (src/hook/HookLeaseController.sol#313-341): |
| 19 | 18 | Medium | slither | src/automators/AutoLeverage.sol:166 | uninitialized-local: AutoLeverage._execute(AutoLeverage.ExecuteParams).state (src/automators/AutoLeverage.sol#166) is a local variable never |
| 20 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:46 | uninitialized-local: RevertHookPositionActions.autoExit(PoolKey,uint256,bool).debtShares (src/hook/RevertHookPositionActions.sol#46) is a lo |
| 21 | 18 | Medium | slither | src/vault/transformers/LeverageTransformer.sol:378 | uninitialized-local: LeverageTransformer.leverageIn(LeverageTransformer.LeverageInParams).otherToken (src/vault/transformers/LeverageTransfo |
| 22 | 18 | Medium | slither | src/vault/V4Vault.sol:927 | uninitialized-local: V4Vault.liquidate(IVault.LiquidateParams).state (src/vault/V4Vault.sol#927) is a local variable never initialized |
| 23 | 18 | Medium | slither | src/automators/AutoExit.sol:163 | uninitialized-local: AutoExit.execute(AutoExit.ExecuteParams).state (src/automators/AutoExit.sol#163) is a local variable never initialized |
| 24 | 18 | Medium | slither | src/automators/AutoLend.sol:291 | uninitialized-local: AutoLend.withdraw(AutoLend.WithdrawParams).newTokenId (src/automators/AutoLend.sol#291) is a local variable never initi |
| 25 | 18 | Medium | slither | src/automators/AutoExit.sol:115 | unused-return: AutoExit.execute(AutoExit.ExecuteParams) (src/automators/AutoExit.sol#115-244) ignores return value by (debt,None,None,None,N |
| 26 | 18 | Medium | slither | src/vault/transformers/LeverageTransformer.sol:228 | unused-return: LeverageTransformer.leverageDown(LeverageTransformer.LeverageDownParams) (src/vault/transformers/LeverageTransformer.sol#228- |
| 27 | 18 | Medium | slither | src/hook/HookAuctionController.sol:1066 | unused-return: HookAuctionController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookAuctionController.sol#1066-1093) ignores return  |
| 28 | 18 | Medium | slither | src/vault/liquidation/FlashloanLiquidator.sol:64 | unused-return: FlashloanLiquidator.liquidate(FlashloanLiquidator.LiquidateParams) (src/vault/liquidation/FlashloanLiquidator.sol#64-94) igno |
| 29 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:245 | unused-return: RevertHookPositionActions.autoCollect(uint256[]) (src/hook/RevertHookPositionActions.sol#245-261) ignores return value by poo |
| 30 | 18 | Medium | slither | src/hook/RevertHookAutoLeverageActions.sol:41 | unused-return: RevertHookAutoLeverageActions.autoLeverage(PoolKey,uint256,bool) (src/hook/RevertHookAutoLeverageActions.sol#41-95) ignores r |
| 31 | 18 | Medium | slither | src/automators/AutoLend.sol:143 | unused-return: AutoLend.deposit(AutoLend.DepositParams) (src/automators/AutoLend.sol#143-225) ignores return value by (None,currentTick,None |
| 32 | 18 | Medium | slither | src/vault/liquidation/FlashloanLiquidator.sol:96 | unused-return: FlashloanLiquidator.uniswapV3FlashCallback(uint256,uint256,bytes) (src/vault/liquidation/FlashloanLiquidator.sol#96-150) igno |
| 33 | 18 | Medium | slither | src/hook/RevertHookMigrationActions.sol:154 | unused-return: RevertHookMigrationActions.afterAddLiquidity(PoolKey,uint256,int256,bytes) (src/hook/RevertHookMigrationActions.sol#154-207)  |
| 34 | 18 | Medium | slither | src/automators/AutoLeverage.sol:108 | unused-return: AutoLeverage.execute(AutoLeverage.ExecuteParams) (src/automators/AutoLeverage.sol#108-119) ignores return value by IVault(par |
| 35 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:161 | unused-return: RevertHookPositionActions.autoRange(PoolKey,uint256) (src/hook/RevertHookPositionActions.sol#161-239) ignores return value by |
| 36 | 18 | Medium | slither | src/automators/AutoLeverage.sol:124 | unused-return: AutoLeverage._execute(AutoLeverage.ExecuteParams) (src/automators/AutoLeverage.sol#124-214) ignores return value by (newDebt, |
| 37 | 18 | Medium | slither | src/hook/RevertHookSwapActions.sol:123 | unused-return: RevertHookSwapActions.executeSwap(PoolKey,bool,uint256,uint256,RevertHookState.Mode) (src/hook/RevertHookSwapActions.sol#123- |
| 38 | 18 | Medium | slither | src/vault/transformers/V4Utils.sol:226 | unused-return: V4Utils._execute(uint256,V4Utils.Instructions) (src/vault/transformers/V4Utils.sol#226-258) ignores return value by (poolKey, |
| 39 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:266 | unused-return: RevertHookPositionActions.autoCollectForVault(uint256,address) (src/hook/RevertHookPositionActions.sol#266-270) ignores retur |
| 40 | 18 | Medium | slither | src/vault/transformers/V4Utils.sol:667 | unused-return: V4Utils.swapAndIncreaseLiquidity(V4Utils.SwapAndIncreaseLiquidityParams) (src/vault/transformers/V4Utils.sol#667-707) ignores |
| 41 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:271 | unused-return: RevertHookAutoLendActions.autoLendForceExit(uint256) (src/hook/RevertHookAutoLendActions.sol#271-298) ignores return value by |
| 42 | 18 | Medium | slither | src/hook/HookLeaseController.sol:1173 | unused-return: HookLeaseController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookLeaseController.sol#1173-1190) ignores return valu |
| 43 | 18 | Medium | slither | src/automators/AutoLend.sol:229 | unused-return: AutoLend.withdraw(AutoLend.WithdrawParams) (src/automators/AutoLend.sol#229-352) ignores return value by (sqrtPriceX96,curren |
| 44 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:304 | unused-return: RevertHookAutoLendActions.autoLendDeposit(PoolKey,uint256,bool) (src/hook/RevertHookAutoLendActions.sol#304-372) ignores retu |

## Money map

See `stage1/money-map.md` (93 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: none found; 0 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

- harness leaves 20/20 top promises unbound and undeclared: A06, X02, L01, O01, L06, S03, G11, A03, L02, G01, G04, G08, P01, A01, X03, X01, L05, S02, A02, T01
- coverage gate: 80/84 money functions are never exercised by the harness: RevertHook.autoExit, RevertHook.autoRange, RevertHook.autoLeverage, RevertHook.autoLendForceExit, RevertHook.autoCollect, RevertHook.autoCollectForVault, RevertHook.unlockCallback, RevertHook.setSwapProtectionConfig, RevertHook.setPositionConfig, RevertHook.migrateVaultPosition, AutoCollect.execute, AutoExit.execute
- AI review: 0 claims, 0 with a replayed proof, 0 proven but not bound to a property: none
- coverage gate: 57/84 money functions are never exercised by the harness: RevertHook.autoExit, RevertHook.autoRange, RevertHook.autoLeverage, RevertHook.autoLendForceExit, RevertHook.autoCollect, RevertHook.autoCollectForVault, RevertHook.setSwapProtectionConfig, RevertHook.setPositionConfig, RevertHook.migrateVaultPosition, AutoCollect.execute, AutoExit.execute, AutoLend.forceExit
