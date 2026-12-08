# hunt-engine report

- Target: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-engine/targets/2026-10-revert-v4lend-hunt` @ `5bfc01f04f17d774020f99aeeacfa936aeaaa981`
- Run: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-engine/runs/holdout-v4lend-prep-20261208-154545`  (generated 2026-12-08T19:16:12+00:00)
- Protocol types: amm, vault, lending
- Promises from: /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-library/promises.json
- Harness: **ai** (20 properties: property_actor_no_free_profit, property_bad_debt_socialised_fairly, property_borrow_caps, property_borrow_keeps_health, property_debt_moves_only_by_repay, property_debt_share_sums, property_escrow_solvent, property_flash_helper_stateless, property_lender_claims_backed, property_liquidation_keeps_owner, property_liquidator_payout_capped, property_loaninfo_no_panic, property_no_borrow_on_stale_price, property_no_owner_liquidation_via_helper, property_one_record_per_loan, property_only_owner_controls_loan, property_rounding_favours_vault, property_sandwich_cannot_overpay_liquidator, property_share_price_fair, property_unhealthy_is_liquidatable)

## Stage timings (s)

| stage | seconds |
|---|---|
| stage0 | 35.5 |
| stage1 | 50.5 |
| stage2-harness | 143.7 |
| stage2 | 1060.9 |
| stage3 | 456.6 |
| stage4 | 0.0 |
| new-stages | 155.9 |

## Per-tool table

| stage | tool | phase | rc | seconds | breaks/findings | proven | notes |
|---|---|---|---|---|---|---|---|
| stage2 | foundry-invariant | short | timeout | 456.0 | 0 | 0 |  |
| stage2 | medusa | short | 7 | 323.4 | 2 | 1 | {"calls": null} |
| stage2 | echidna | short | timeout | 469.0 | 0 | 0 |  |
| stage2 | foundry-invariant | long | 1 | 576.4 | 2 | 2 | {"calls": 1595200} |
| stage2 | medusa | long | 7 | 401.2 | 4 | 2 | {"calls": null} |
| stage2 | echidna | long | timeout | 588.5 | 0 | 0 |  |
| stage2 | ityfuzz | invariant | off-by-default | None | 0 | 0 | {"note": "enable with --enable-tool ityfuzz"} |
| stage3 | forge-symbolic |  | off-by-default | None | 0 | 0 | {"note": "enable with --enable-tool forge-symbolic"} |
| stage3 | halmos |  | timeout | 421.5 | 0 | 0 | {"passed": 0, "timeouts": 0} |
| stage3 | echidna-verify | verify | timeout | 165.1 | 0 | 0 | {"verified": 0, "unknown": 0} |
| stage3 | certora |  | skipped | None | 0 | 0 | {"reason": "open-source CertoraProver not built locally (install/certora.sh); cloud mode needs a paid/registered CERTORAKEY - not used"} |
| stage3 | forge-mutate |  | timeout | 35.1 | 0 | 0 | {"counts": {}, "note": "mutation run hit its time budget; counts are partial"} |
| stage1 | slither | static | ok | 20.8 | 336 | - | |
| stage1 | aderyn | static | ok | 4.2 | 436 | - | |
| stage1 | wake | static | rc=1 (no json report) | 2.3 | 0 | - | |
| stage1 | moneymap | static | ok | 19.8 | 84 | - | |

## Invariant breaks (2)

### #1 [PROVEN] Invariant broken: property_share_price_fair  (score 155)
- found by: medusa(short), foundry-invariant(long), medusa(long)
- severity hint: needs triage
- repro: `test/recon/Repro_01_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_02_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_04_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_05_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_08_medusa.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAILED] Property Test: CryticTester.property_share_price_fair()
Test for method "CryticTester.property_share_price_fair()" failed after the following call sequence:
[Call Sequence]
1) CryticTester.vault_donate(uint256)(280999668633420528978071742086507211342858195165015605816102380341207588993) (block=55, time=55, gas=12500000, gasprice=0, value=0, sender=0x20000)
2) CryticTester.pos_mint(uint256,uint256,uint256)(25836480302373891099406426886028904994696502618104316835399788545422443, 13803492693581127574869511724548606387031482927553405520239289494046025, 119835464364326138527211436438091949047512705795) (block=55, time=55, gas=12500000, gasprice=0, value=0, sender=0x30000)
3) CryticTester.vault_create(uint256)(33646547327644933003279252601577266053584553886422596040759314190510586) (block=55, time=55, gas=12500000, gasprice=0, value=0, sender=0x10000)
4) CryticTester.vault_borrow(uint256,uint256)(452312848583266388373324160121625908968165089769158319777923144333286049470, 1280515) (block=55, time=55, gas=12500000, gasprice=0, value=0, sender=0x20000)
5) CryticTester.pos_mint(uint256,uint256,uint256)(18092514094258427388899998819477470716081060457780865402249373723496656447117, 4
```

### #2 [PROVEN] Invariant broken: property_no_owner_liquidation_via_helper  (score 155)
- found by: foundry-invariant(long), medusa(long)
- severity hint: needs triage
- repro: `test/recon/Repro_03_foundry.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_06_medusa.sol` -> forge status **Failure** (Failure = reproduced)
- repro: `test/recon/Repro_07_medusa.sol` -> forge status **Failure** (Failure = reproduced)

```
[FAIL: property_no_owner_liquidation_via_helper] invariant_property_no_owner_liquidation_via_helper
	[Sequence] (original: 385, shrunk: 11)
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,uint256,uint256) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,uint256,uint256) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,uint256,uint256) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=pos_mint(uint256,uint256,uint256) args=[0, 0, 0]
		sender=0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38 addr=[test/recon/CryticToFoundry.sol:CryticToFoundry]0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 calldata=admin_setLimits(uint256,uint256,uint256,uint256,uint256) args=[0, 0, 16, 0, 16]
```


## New detection stages (enabled: shadow_ledger, fork_diff, untested_money, time_adversary)

| stage | leads | ran ok / tools | seconds | note |
|---|---|---|---|---|
| fork_diff | 1 | null | None |  |
| shadow_ledger | 0 | null | None | no AI shadow model (<harness-dir>/shadow/*.sol) - write one from docs only to enable this stage |
| time_adversary | 0 | false | 110.0 |  |
| untested_money | 0 | null | 153.8 |  |

| rank | score | stage | money map | promises | lead |
|---|---|---|---|---|---|
| 9 | 20.5 | fork_diff | yes |  | [fork_diff] FlashloanLiquidator.uniswapV3FlashCallback: 1 changed math line(s) vs v3-periphery/contracts/examples/PairFlash.sol (modified) |

## Static leads (top 40 of 661 unique in-scope, 0 marked KNOWN)

| rank | score | impact | tools | where | lead |
|---|---|---|---|---|---|
| 3 | 25 | High | slither | src/automators/AutoLend.sol:143 | reentrancy-balance: Reentrancy in AutoLend.deposit(AutoLend.DepositParams) (src/automators/AutoLend.sol#143-225): |
| 4 | 25 | High | slither | src/hook/HookAuctionController.sol:276 | reentrancy-balance: Reentrancy in HookAuctionController.bidNext(PoolKey,address,uint256) (src/hook/HookAuctionController.sol#276-324): |
| 5 | 25 | High | slither | src/hook/RevertHookAutoLendActions.sol:304 | reentrancy-balance: Reentrancy in RevertHookAutoLendActions.autoLendDeposit(PoolKey,uint256,bool) (src/hook/RevertHookAutoLendActions.sol#30 |
| 6 | 25 | High | slither | src/hook/HookLeaseController.sol:1173 | reentrancy-balance: Reentrancy in HookLeaseController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookLeaseController.sol#1173-1190): |
| 7 | 25 | High | slither | src/hook/HookAuctionController.sol:1066 | reentrancy-balance: Reentrancy in HookAuctionController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookAuctionController.sol#1066-10 |
| 8 | 25 | High | slither | src/automators/AutoLend.sol:143 | reentrancy-eth: Reentrancy in AutoLend.deposit(AutoLend.DepositParams) (src/automators/AutoLend.sol#143-225): |
| 10 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:304 | reentrancy-no-eth: Reentrancy in RevertHookAutoLendActions.autoLendDeposit(PoolKey,uint256,bool) (src/hook/RevertHookAutoLendActions.sol#304 |
| 11 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:41 | reentrancy-no-eth: Reentrancy in RevertHookPositionActions.autoExit(PoolKey,uint256,bool) (src/hook/RevertHookPositionActions.sol#41-95): |
| 12 | 18 | Medium | slither | src/hook/HookLeaseController.sol:435 | reentrancy-no-eth: Reentrancy in HookLeaseController.exitLease(PoolKey) (src/hook/HookLeaseController.sol#435-452): |
| 13 | 18 | Medium | slither | src/vault/V4Vault.sol:908 | reentrancy-no-eth: Reentrancy in V4Vault.liquidate(IVault.LiquidateParams) (src/vault/V4Vault.sol#908-990): |
| 14 | 18 | Medium | slither | src/vault/V4Vault.sol:669 | reentrancy-no-eth: Reentrancy in V4Vault.transform(uint256,address,bytes) (src/vault/V4Vault.sol#669-746): |
| 15 | 18 | Medium | slither | src/automators/AutoLend.sol:368 | reentrancy-no-eth: Reentrancy in AutoLend.forceExit(uint256) (src/automators/AutoLend.sol#368-421): |
| 16 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:271 | reentrancy-no-eth: Reentrancy in RevertHookAutoLendActions.autoLendForceExit(uint256) (src/hook/RevertHookAutoLendActions.sol#271-298): |
| 17 | 18 | Medium | slither | src/hook/HookLeaseController.sol:313 | reentrancy-no-eth: Reentrancy in HookLeaseController.buyout(PoolKey,address,uint256,uint256) (src/hook/HookLeaseController.sol#313-341): |
| 18 | 18 | Medium | slither | src/automators/AutoLeverage.sol:166 | uninitialized-local: AutoLeverage._execute(AutoLeverage.ExecuteParams).state (src/automators/AutoLeverage.sol#166) is a local variable never |
| 19 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:46 | uninitialized-local: RevertHookPositionActions.autoExit(PoolKey,uint256,bool).debtShares (src/hook/RevertHookPositionActions.sol#46) is a lo |
| 20 | 18 | Medium | slither | src/vault/transformers/LeverageTransformer.sol:378 | uninitialized-local: LeverageTransformer.leverageIn(LeverageTransformer.LeverageInParams).otherToken (src/vault/transformers/LeverageTransfo |
| 21 | 18 | Medium | slither | src/vault/V4Vault.sol:927 | uninitialized-local: V4Vault.liquidate(IVault.LiquidateParams).state (src/vault/V4Vault.sol#927) is a local variable never initialized |
| 22 | 18 | Medium | slither | src/automators/AutoExit.sol:163 | uninitialized-local: AutoExit.execute(AutoExit.ExecuteParams).state (src/automators/AutoExit.sol#163) is a local variable never initialized |
| 23 | 18 | Medium | slither | src/automators/AutoLend.sol:291 | uninitialized-local: AutoLend.withdraw(AutoLend.WithdrawParams).newTokenId (src/automators/AutoLend.sol#291) is a local variable never initi |
| 24 | 18 | Medium | slither | src/automators/AutoExit.sol:115 | unused-return: AutoExit.execute(AutoExit.ExecuteParams) (src/automators/AutoExit.sol#115-244) ignores return value by (debt,None,None,None,N |
| 25 | 18 | Medium | slither | src/vault/transformers/LeverageTransformer.sol:228 | unused-return: LeverageTransformer.leverageDown(LeverageTransformer.LeverageDownParams) (src/vault/transformers/LeverageTransformer.sol#228- |
| 26 | 18 | Medium | slither | src/hook/HookAuctionController.sol:1066 | unused-return: HookAuctionController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookAuctionController.sol#1066-1093) ignores return  |
| 27 | 18 | Medium | slither | src/vault/liquidation/FlashloanLiquidator.sol:64 | unused-return: FlashloanLiquidator.liquidate(FlashloanLiquidator.LiquidateParams) (src/vault/liquidation/FlashloanLiquidator.sol#64-94) igno |
| 28 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:245 | unused-return: RevertHookPositionActions.autoCollect(uint256[]) (src/hook/RevertHookPositionActions.sol#245-261) ignores return value by poo |
| 29 | 18 | Medium | slither | src/hook/RevertHookAutoLeverageActions.sol:41 | unused-return: RevertHookAutoLeverageActions.autoLeverage(PoolKey,uint256,bool) (src/hook/RevertHookAutoLeverageActions.sol#41-95) ignores r |
| 30 | 18 | Medium | slither | src/automators/AutoLend.sol:143 | unused-return: AutoLend.deposit(AutoLend.DepositParams) (src/automators/AutoLend.sol#143-225) ignores return value by (None,currentTick,None |
| 31 | 18 | Medium | slither | src/vault/liquidation/FlashloanLiquidator.sol:96 | unused-return: FlashloanLiquidator.uniswapV3FlashCallback(uint256,uint256,bytes) (src/vault/liquidation/FlashloanLiquidator.sol#96-150) igno |
| 32 | 18 | Medium | slither | src/hook/RevertHookMigrationActions.sol:154 | unused-return: RevertHookMigrationActions.afterAddLiquidity(PoolKey,uint256,int256,bytes) (src/hook/RevertHookMigrationActions.sol#154-207)  |
| 33 | 18 | Medium | slither | src/automators/AutoLeverage.sol:108 | unused-return: AutoLeverage.execute(AutoLeverage.ExecuteParams) (src/automators/AutoLeverage.sol#108-119) ignores return value by IVault(par |
| 34 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:161 | unused-return: RevertHookPositionActions.autoRange(PoolKey,uint256) (src/hook/RevertHookPositionActions.sol#161-239) ignores return value by |
| 35 | 18 | Medium | slither | src/automators/AutoLeverage.sol:124 | unused-return: AutoLeverage._execute(AutoLeverage.ExecuteParams) (src/automators/AutoLeverage.sol#124-214) ignores return value by (newDebt, |
| 36 | 18 | Medium | slither | src/hook/RevertHookSwapActions.sol:123 | unused-return: RevertHookSwapActions.executeSwap(PoolKey,bool,uint256,uint256,RevertHookState.Mode) (src/hook/RevertHookSwapActions.sol#123- |
| 37 | 18 | Medium | slither | src/vault/transformers/V4Utils.sol:226 | unused-return: V4Utils._execute(uint256,V4Utils.Instructions) (src/vault/transformers/V4Utils.sol#226-258) ignores return value by (poolKey, |
| 38 | 18 | Medium | slither | src/hook/RevertHookPositionActions.sol:266 | unused-return: RevertHookPositionActions.autoCollectForVault(uint256,address) (src/hook/RevertHookPositionActions.sol#266-270) ignores retur |
| 39 | 18 | Medium | slither | src/vault/transformers/V4Utils.sol:667 | unused-return: V4Utils.swapAndIncreaseLiquidity(V4Utils.SwapAndIncreaseLiquidityParams) (src/vault/transformers/V4Utils.sol#667-707) ignores |
| 40 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:271 | unused-return: RevertHookAutoLendActions.autoLendForceExit(uint256) (src/hook/RevertHookAutoLendActions.sol#271-298) ignores return value by |
| 41 | 18 | Medium | slither | src/hook/HookLeaseController.sol:1173 | unused-return: HookLeaseController.donateExternal(PoolKey,Currency,uint256) (src/hook/HookLeaseController.sol#1173-1190) ignores return valu |
| 42 | 18 | Medium | slither | src/automators/AutoLend.sol:229 | unused-return: AutoLend.withdraw(AutoLend.WithdrawParams) (src/automators/AutoLend.sol#229-352) ignores return value by (sqrtPriceX96,curren |
| 43 | 18 | Medium | slither | src/hook/RevertHookAutoLendActions.sol:304 | unused-return: RevertHookAutoLendActions.autoLendDeposit(PoolKey,uint256,bool) (src/hook/RevertHookAutoLendActions.sol#304-372) ignores retu |

## Money map

See `stage1/money-map.md` (93 money functions) and `stage1/money-cfg/*.dot` (Wake CFGs).

## Known-issue filter

Sources: none found; 0 bot-report items parsed.

## AI steps (pluggable)

Task files in `ai-tasks/`: 01-hunt, 02-harness, 03-triage, 04-dedupe, 05-poc, 06-should-submit. Fill, then `./hunt resume <run> --from-stage 2`.

## Notes / gaps

- harness leaves 20/20 top promises unbound and undeclared: A06, X02, L01, O01, L06, S03, G11, A03, L02, G01, G04, G08, P01, A01, X03, X01, L05, S02, A02, T01
- coverage gate: 80/84 money functions are never exercised by the harness: RevertHook.autoExit, RevertHook.autoRange, RevertHook.autoLeverage, RevertHook.autoLendForceExit, RevertHook.autoCollect, RevertHook.autoCollectForVault, RevertHook.unlockCallback, RevertHook.setSwapProtectionConfig, RevertHook.setPositionConfig, RevertHook.migrateVaultPosition, AutoCollect.execute, AutoExit.execute
- coverage gate: 68/84 money functions are never exercised by the harness: RevertHook.autoExit, RevertHook.autoRange, RevertHook.autoLeverage, RevertHook.autoLendForceExit, RevertHook.autoCollect, RevertHook.autoCollectForVault, RevertHook.unlockCallback, RevertHook.setSwapProtectionConfig, RevertHook.setPositionConfig, RevertHook.migrateVaultPosition, AutoCollect.execute, AutoExit.execute
