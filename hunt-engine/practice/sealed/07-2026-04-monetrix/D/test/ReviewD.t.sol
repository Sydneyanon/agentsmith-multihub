// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import "./DBase.sol";
import {MonetrixConfig} from "../../../src/core/MonetrixConfig.sol";
import {PrecompileReader} from "../../../src/core/PrecompileReader.sol";
import {ActionEncoder} from "../../../src/core/ActionEncoder.sol";

/// Chain reviewer D. Mock precompile formats relied on (real source, lib/hyper-evm-lib):
///  - 0x801 spotBalance -> (uint64 total, uint64 hold, uint64 entryNtl)  lib/hyper-evm-lib/src/PrecompileLib.sol (struct SpotBalance)
///  - 0x80F accountMarginSummary(uint32 dex, address) -> (int64 accountValue,uint64,uint64,int64)
///  - L1 actions are asynchronous: CoreWriter only queues (lib/hyper-evm-lib/test/simulation/CoreWriterSim.sol),
///    a failing action is dropped after the EVM tx already succeeded.
contract ReviewD is DBase {
    function _mp(address a) internal pure returns (D_MockPrecompile) {
        return D_MockPrecompile(payable(a));
    }

    function _mockSpot(address acct, uint64 token, uint64 total, uint64 hold) internal {
        _mp(HyperCoreConstants.PRECOMPILE_SPOT_BALANCE).setResponse(abi.encode(acct, token), abi.encode(total, hold, uint64(0)));
    }

    // ───────────────────────────────────────────────────────────────
    // D01 (chain F-06 gap -> step yield -> JIT stake -> immediate cooldown)
    // injectYield is an instant step in the share price. A staker who enters one
    // block before distributeYield and calls cooldownShares one block after takes a
    // pro-rata share of the WHOLE period's yield (here a 30-day catch-up settle).
    function test_D01_jitStakeCapturesPeriodYield() public {
        usdc.mint(user2, 1_000_000e6);
        _deposit(user1, 100_000e6);
        _stake(user1, 100_000e6); // honest staker, staked for the whole period

        // 30 days of realised profit, no settle in between (F-06: cap accrues with elapsed)
        usdc.mint(address(vault), 900e6);
        vm.warp(block.timestamp + 30 days);
        vm.prank(operator);
        vault.settle(900e6);

        // attacker front-runs distributeYield: deposit + stake 9x the honest stake
        _deposit(user2, 900_000e6);
        _stake(user2, 900_000e6);

        vm.prank(operator);
        vault.distributeYield(); // userShare = 630 USDM

        // attacker exits in the very next call: assets are fixed at request time
        uint256 sh = susdm.balanceOf(user2);
        vm.prank(user2);
        uint256 id = susdm.cooldownShares(sh);
        vm.warp(block.timestamp + 3 days);
        vm.prank(user2);
        susdm.claimUnstake(id);

        uint256 attackerProfit = usdm.balanceOf(user2) - 900_000e6;
        uint256 honestGain = susdm.convertToAssets(susdm.balanceOf(user1)) - 100_000e6;
        emit log_named_uint("attacker profit (USDM, 6dp)", attackerProfit);
        emit log_named_uint("honest staker gain (USDM, 6dp)", honestGain);
        assertGt(attackerProfit, 566e6, "attacker took ~90% of 30 days of user yield with zero time staked");
        assertLt(honestGain, 64e6, "honest 30-day staker got ~63 instead of 630");
    }

    // ───────────────────────────────────────────────────────────────
    // D02 (chain F-19 -> counter exhausted -> both principal bridges revert -> claims stuck)
    // bridgePrincipalFromL1 decrements outstandingL1Principal at request time. The L1
    // send is asynchronous; when L1 drops it (USDC on hold in resting hedge orders) the
    // counter is never restored. After routine retries the counter is 0 while the
    // principal is still on L1: bridgePrincipalFromL1 AND the Governor emergency path
    // both revert, and the user's matured claim cannot be paid.
    function test_D02_droppedL1SendsExhaustPrincipalCounter_redemptionsStuck() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        assertEq(vault.outstandingL1Principal(), 1000e6);

        uint256 id = _requestRedeem(user1, 500e6);

        // all L1 USDC is on hold (resting spot-buy hedge order): total=1000, hold=1000
        _mockSpot(address(vault), 0, 1000e6 * 100, 1000e6 * 100);

        vm.startPrank(operator);
        vault.bridgePrincipalFromL1(500e6); // guard passes, L1 drops the send
        assertEq(usdc.balanceOf(address(vault)), 0, "nothing arrived");
        vault.bridgePrincipalFromL1(500e6); // routine retry, dropped again
        vm.stopPrank();
        assertEq(vault.outstandingL1Principal(), 0, "counter exhausted, 1000 USDC principal still on L1");

        // hold released, L1 USDC fully available now
        _mockSpot(address(vault), 0, 1000e6 * 100, 0);
        assertEq(accountant.totalBackingSigned(), int256(1000e6), "backing is all on L1");

        vm.prank(operator);
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.bridgePrincipalFromL1(500e6);

        vm.prank(admin); // Governor emergency path uses the same counter
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.emergencyBridgePrincipalFromL1(500e6);

        vm.prank(operator); // yield path is bounded by surplus (= 0)
        vm.expectRevert(bytes("yield shortfall"));
        vault.bridgeYieldFromL1(500e6);

        vm.warp(block.timestamp + 3 days);
        vm.prank(user1);
        vm.expectRevert(bytes("RedeemEscrow: insufficient liquidity"));
        vault.claimRedeem(id);
    }

    // ───────────────────────────────────────────────────────────────
    // D03: Guardian's pauseOperator (documented as leaving user fund I/O untouched)
    // freezes redemption funding: the Vault holds the USDC but only the operator-gated
    // fundRedemptions can move it to RedeemEscrow.
    function test_D03_pauseOperatorFreezesRedemptionPayout() public {
        _deposit(user1, 1000e6);
        uint256 id = _requestRedeem(user1, 1000e6);
        vm.prank(admin);
        vault.pauseOperator();
        vm.warp(block.timestamp + 3 days);

        assertFalse(vault.paused(), "user flows not paused");
        assertEq(usdc.balanceOf(address(vault)), 1000e6, "vault holds the USDC");

        vm.prank(operator);
        vm.expectRevert(bytes("operator paused"));
        vault.fundRedemptions(0);

        vm.prank(user1);
        vm.expectRevert(bytes("RedeemEscrow: insufficient liquidity"));
        vault.claimRedeem(id);
    }

    // ───────────────────────────────────────────────────────────────
    // D05: INV-2 as written (rate = totalAssets/totalSupply never decreases) is broken
    // by a plain sUSDM.deposit after yield, because shares are priced with the
    // virtual offset (totalAssets+1)/(totalSupply+1e6).
    function test_D05_rateDecreasesOnDeposit() public {
        _deposit(user1, 1_000_000e6);
        _stake(user1, 1e6); // 1 USDM staked
        usdc.mint(address(vault), 300e6);
        vm.warp(block.timestamp + 1 days);
        vm.startPrank(operator);
        vault.settle(300e6);
        vault.distributeYield(); // 210 USDM injected
        vm.stopPrank();

        uint256 rateBefore = (susdm.totalAssets() * 1e18) / susdm.totalSupply();
        _stake(user1, 100e6);
        uint256 rateAfter = (susdm.totalAssets() * 1e18) / susdm.totalSupply();
        emit log_named_uint("rate before", rateBefore);
        emit log_named_uint("rate after ", rateAfter);
        assertLt(rateAfter, rateBefore, "README INV-2 rate decreased on deposit");
    }

    // ───────────────────────────────────────────────────────────────
    // D07: a 1-wei USDC transfer to RedeemEscrow lowers shortfall() by 1 and makes
    // the Operator's exact-shortfall calls revert (bridgePrincipalFromL1, fundRedemptions).
    function test_D07_oneWeiDonationRevertsExactShortfallCalls() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        _requestRedeem(user1, 500e6);
        _mockSpot(address(vault), 0, 1000e6 * 100, 0);

        // griefer front-runs the operator
        vm.prank(user2);
        usdc.transfer(address(redeemEscrow), 1);

        vm.prank(operator);
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.bridgePrincipalFromL1(500e6);

        usdc.mint(address(vault), 500e6); // funds are on the EVM side anyway
        vm.prank(operator);
        vm.expectRevert(bytes("exceeds shortfall"));
        vault.fundRedemptions(500e6);
    }

    // ───────────────────────────────────────────────────────────────
    // D08: while USDM is paused (Guardian), distributeYield reverts as a whole, so the
    // USDC shares of InsuranceFund and Foundation are blocked too.
    function test_D08_usdmPauseBlocksWholeDistribution() public {
        _deposit(user1, 100_000e6);
        _stake(user1, 1000e6);
        usdc.mint(address(vault), 30e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.settle(30e6);
        vm.prank(admin);
        usdm.pause();
        vm.prank(operator);
        vm.expectRevert();
        vault.distributeYield();
        assertEq(usdc.balanceOf(foundation), 0);
        assertEq(usdc.balanceOf(address(yieldEscrow)), 30e6);
    }

    // ───────────────────────────────────────────────────────────────
    // D09 (chain F-01 -> exact-amount settle): a dust requestRedeem right before the
    // Operator's settle lowers distributableSurplus and reverts a settle that proposes
    // the full distributable amount. Cost to the griefer: 1 USDM locked for the cooldown.
    function test_D09_dustRedeemRevertsFullDistributableSettle() public {
        _deposit(user1, 1_000_000e6);
        _deposit(user2, 100e6);
        usdc.mint(address(vault), 200e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault); // working capital goes to L1
        // L1 now holds principal; 200 USDC of yield is bridged back for the settle
        _mockSpot(address(vault), 0, uint64(1_000_100e6) * 100, 0);
        usdc.mint(address(vault), 200e6);
        assertEq(accountant.distributableSurplus(), int256(200e6));

        _requestRedeem(user2, 1e6); // front-run, unfunded -> shortfall 1

        vm.prank(operator);
        vm.expectRevert(bytes("insufficient EVM USDC"));
        vault.settle(200e6);
        assertEq(accountant.distributableSurplus(), int256(199e6));
    }

    // ───────────────────────────────────────────────────────────────
    // D12 (way 3 on first-pass lead A-S27, MOCK-ONLY): _readL1Backing adds 0x80F accountValue
    // + 0x801 spot USDC with no netting. Formats: 0x80F -> (int64 accountValue, uint64 marginUsed,
    // uint64 ntlPos, int64 rawUsd) and 0x801 -> (uint64 total, uint64 hold, uint64 entryNtl)
    // (lib/hyper-evm-lib/src/PrecompileLib.sol structs AccountMarginSummary / SpotBalance).
    // The SEMANTIC modelled here - a Portfolio-Margin / unified account reporting its spot USDC
    // collateral inside accountValue - is NOT in lib/hyper-evm-lib, hence mock-only.
    function test_D12_mockOnly_pmAccountValueIncludesSpot_phantomYieldSettles() public {
        _deposit(user1, 1_000_000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        vm.prank(admin);
        vault.setPmEnabled(true);

        // the only real asset: 1,000,000 USDC of spot collateral on L1
        _mockSpot(address(vault), 0, uint64(1_000_000e6) * 100, 0);
        // unified account: the same collateral is reported as perp accountValue
        _mp(HyperCoreConstants.PRECOMPILE_ACCOUNT_MARGIN_SUMMARY).setResponse(
            abi.encode(uint32(0), address(vault)), abi.encode(int64(1_000_000e6), uint64(0), uint64(0), int64(0))
        );
        assertEq(accountant.totalBackingSigned(), int256(2_000_000e6), "collateral counted twice");
        assertEq(accountant.surplus(), int256(1_000_000e6), "phantom surplus");

        // operator routine: bridge 'yield' back and settle within the APR cap
        vm.prank(operator);
        vault.bridgeYieldFromL1(300e6);
        usdc.mint(address(vault), 300e6); // arrival on EVM
        _mockSpot(address(vault), 0, uint64(1_000_000e6 - 300e6) * 100, 0);
        _mp(HyperCoreConstants.PRECOMPILE_ACCOUNT_MARGIN_SUMMARY).setResponse(
            abi.encode(uint32(0), address(vault)), abi.encode(int64(1_000_000e6 - 300e6), uint64(0), uint64(0), int64(0))
        );
        vm.prank(operator);
        vault.settle(300e6); // Gate 3 passes on phantom surplus

        uint256 realAssets = usdc.balanceOf(address(vault)) + (1_000_000e6 - 300e6);
        assertEq(realAssets, 1_000_000e6 - 300e6, "300 USDC of principal left as 'yield'");
        assertLt(realAssets, usdm.totalSupply(), "USDM now under-backed");
    }

    // ───────────────────────────────────────────────────────────────
    // D13 (chain F-06 gap + F-08 root, no attacker): settle has no per-injection cap, but
    // distributeYield always pulls the whole YieldEscrow balance and injectYield hard-reverts
    // above maxYieldPerInjection. A catch-up settle after a long gap bricks distribution.
    function test_D13_catchUpSettleExceedsInjectionCap_distributionBricked() public {
        for (uint256 i = 0; i < 10; i++) {
            usdc.mint(user1, 1_000_000e6);
            _deposit(user1, 1_000_000e6);
        }
        _stake(user1, 1_000_000e6);
        usdc.mint(address(vault), 2_000_000e6); // two years of realised profit
        vm.warp(block.timestamp + 730 days);
        vm.prank(operator);
        vault.settle(2_000_000e6); // passes all four gates
        vm.prank(operator);
        vm.expectRevert(bytes("sUSDM: yield exceeds max"));
        vault.distributeYield(); // userShare 1.4M > 1M cap; insurance/foundation shares blocked too
    }

    // ───────────────────────────────────────────────────────────────
    // D14: keeperBridge(Multisig) books the amount into outstandingL1Principal, but the
    // return path (_sendL1Bridge) only reads and debits the VAULT's own L1 account.
    function test_D14_multisigBridgedPrincipalHasNoReturnPath() public {
        address ms = address(0x1157);
        vm.startPrank(admin);
        vault.setMultisigVault(ms);
        vault.setMultisigVaultEnabled(true);
        vm.stopPrank();
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Multisig);
        _mockSpot(ms, 0, 1000e6 * 100, 0); // USDC credited to the multisig L1 account
        assertEq(vault.outstandingL1Principal(), 1000e6);
        assertEq(accountant.totalBackingSigned(), int256(1000e6));

        _requestRedeem(user1, 1000e6);
        vm.prank(operator);
        vm.expectRevert(bytes("L1 USDC insufficient (unwind hedge or wait for settlement)"));
        vault.bridgePrincipalFromL1(1000e6);
        vm.prank(admin);
        vm.expectRevert(bytes("L1 USDC insufficient (unwind hedge or wait for settlement)"));
        vault.emergencyBridgePrincipalFromL1(1000e6);
    }

    uint32 constant PERP = 3;
    uint32 constant SPOT = 150;
    uint32 constant PAIR = 10107;

    function _addAsset() internal {
        vm.prank(admin);
        config.addTradeableAsset(MonetrixConfig.TradeableAsset({perpIndex: PERP, spotIndex: SPOT, spotPairAssetId: PAIR}));
    }

    function _mockMeta(uint8 weiDec, uint8 perpSzDec, uint64 px) internal {
        PrecompileReader.TokenInfo memory ti = PrecompileReader.TokenInfo({
            name: "TKN", spots: new uint64[](0), deployerTradingFeeShare: 0, deployer: address(0),
            evmContract: address(0), szDecimals: 2, weiDecimals: weiDec, evmExtraWeiDecimals: 0
        });
        _mp(HyperCoreConstants.PRECOMPILE_TOKEN_INFO).setResponse(abi.encode(SPOT), abi.encode(ti));
        PrecompileReader.PerpAssetInfo memory pi = PrecompileReader.PerpAssetInfo({
            coin: "TKN", marginTableId: 0, szDecimals: perpSzDec, maxLeverage: 10, onlyIsolated: false
        });
        _mp(HyperCoreConstants.PRECOMPILE_PERP_ASSET_INFO).setResponse(abi.encode(PERP), abi.encode(pi));
        _mp(HyperCoreConstants.PRECOMPILE_ORACLE_PX).setResponse(abi.encode(PERP), abi.encode(px));
    }

    // ───────────────────────────────────────────────────────────────
    // D16 (MOCK-ONLY, 0x811 is not in lib/hyper-evm-lib): under pmEnabled, executeHedge registers
    // the hedge token in vaultSupplied at ORDER time. If the order never fills (IOC miss) the
    // 0x811 slot is never activated; the strict read (res.length >= 128) then reverts and with it
    // totalBackingSigned, settle and bridgeYieldFromL1 - until the Operator removes the entry.
    function test_D16_mockOnly_hedgeRegistersUnactivatedSlot_backingReverts() public {
        _addAsset();
        vm.prank(admin);
        vault.setPmEnabled(true);
        _deposit(user1, 1000e6);
        usdc.mint(address(vault), 10e6);
        vm.warp(block.timestamp + 1 days);
        assertEq(accountant.surplus(), int256(10e6));

        ActionEncoder.HedgeParams memory hp = ActionEncoder.HedgeParams({
            spotAsset: PAIR, perpAsset: PERP, size: 1e8, spotPrice: 1e8, perpPrice: 1e8,
            cloid: 0, tif: 3, spotReduceOnly: false, perpReduceOnly: false
        });
        vm.prank(operator);
        vault.executeHedge(1, hp); // IOC order, may not fill; slot registered anyway
        assertEq(accountant.vaultSuppliedLength(), 1);

        // model: unactivated 0x811 slot answers with a short/empty response
        _mp(HyperCoreConstants.PRECOMPILE_SUPPLIED_BALANCE).setResponse(abi.encode(address(vault), uint64(SPOT)), hex"00");

        vm.expectRevert(bytes("PrecompileReader: supplied balance read failed"));
        accountant.totalBackingSigned();
        vm.prank(operator);
        vm.expectRevert(bytes("PrecompileReader: supplied balance read failed"));
        vault.settle(100_000);
        vm.expectRevert(bytes("PrecompileReader: supplied balance read failed"));
        vault.yieldShortfall();
    }

    // ───────────────────────────────────────────────────────────────
    // D17: TokenMath.spotNotionalUsdcFromPerpPx requires weiDecimals >= perpSzDecimals. For a
    // listed pair where the spot token's weiDecimals is below the perp's szDecimals, holding any
    // of the token makes totalBackingSigned (and settle) revert. Formats: tokenInfo.weiDecimals /
    // perpAssetInfo.szDecimals, lib/hyper-evm-lib/src/PrecompileLib.sol structs TokenInfo / PerpAssetInfo.
    function test_D17_weiDecimalsBelowPerpSzDecimals_backingReverts() public {
        _addAsset();
        _mockMeta(2, 5, 1e6);
        _deposit(user1, 1000e6);
        assertEq(accountant.totalBackingSigned(), int256(1000e6), "fine while no token is held");
        _mockSpot(address(vault), SPOT, 1, 0); // 1 wei of the hedge token on L1
        vm.expectRevert(bytes("TokenMath: invalid decimals"));
        accountant.totalBackingSigned();
        usdc.mint(address(vault), 10e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vm.expectRevert(bytes("TokenMath: invalid decimals"));
        vault.settle(100_000);
    }

    // ───────────────────────────────────────────────────────────────
    // D18: deposit and redeem are free and pending-redeem USDM stays in totalSupply, so a whale
    // can fill maxTVL, immediately request redemption, and keep every other depositor out for
    // the whole cooldown at zero cost (gets 100% of its USDC back), then repeat.
    function test_D18_freeDepositRedeemCycleHoldsTvlCap() public {
        address whale = address(0xBEEF);
        usdc.mint(whale, 10_000_000e6);
        vm.startPrank(whale);
        usdc.approve(address(vault), type(uint256).max);
        for (uint256 i = 0; i < 10; i++) vault.deposit(1_000_000e6);
        usdm.approve(address(vault), type(uint256).max);
        uint256 id = vault.requestRedeem(10_000_000e6);
        vm.stopPrank();

        // capital never leaves the EVM side (reserved against shortfall) and nobody else can deposit
        assertEq(vault.netBridgeable(), 0, "nothing can be deployed to L1");
        vm.startPrank(user1);
        usdc.approve(address(vault), 100e6);
        vm.expectRevert(bytes("TVL cap exceeded"));
        vault.deposit(100e6);
        vm.stopPrank();

        vm.warp(block.timestamp + 3 days - 1);
        vm.startPrank(user1);
        vm.expectRevert(bytes("TVL cap exceeded"));
        vault.deposit(100e6); // still locked out at the end of the cooldown
        vm.stopPrank();

        vm.warp(block.timestamp + 1);
        vm.prank(operator);
        vault.fundRedemptions(0);
        vm.prank(whale);
        vault.claimRedeem(id);
        assertEq(usdc.balanceOf(whale), 10_000_000e6, "whale paid nothing");
    }
}
