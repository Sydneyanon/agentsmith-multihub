// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import "./ABase.sol";
import {MonetrixConfig} from "../../../src/core/MonetrixConfig.sol";
import {ActionEncoder} from "../../../src/core/ActionEncoder.sol";
import {PrecompileReader} from "../../../src/core/PrecompileReader.sol";

/// Harness so the internal ActionEncoder library can be exercised directly.
contract A_EncoderHarness {
    function spotSend(address d, uint64 t, uint64 a) external {
        ActionEncoder.sendSpotSend(d, t, a);
    }

    function bridgeToL1(uint256 a) external {
        ActionEncoder.sendBridgeToL1(a);
    }
}

/// Re-entrant insurance fund stand-in (used only to show reentrancy does NOT replay).
contract A_ReentrantIF {
    MonetrixVault public v;

    constructor(MonetrixVault _v) {
        v = _v;
    }

    function deposit(uint256) external {
        v.distributeYield();
    }
}

/// Precompile formats relied on by the mocks below (real source, lib/hyper-evm-lib):
///  - 0x801 spotBalance  -> (uint64 total, uint64 hold, uint64 entryNtl)   PrecompileLib.sol:293-297
///  - 0x802 vaultEquity  -> (uint64 equity, uint64 lockedUntilTimestamp ms) PrecompileLib.sol:299-302,
///                          ms unit: test/simulation/hyper-core/CoreExecution.sol:487-488,505
///  - 0x807 oraclePx     -> uint64                                          PrecompileLib.sol:215-219
///  - 0x80A perpAssetInfo-> (string,uint32,uint8 szDecimals,uint8,bool)     PrecompileLib.sol:321-327
///  - 0x80C tokenInfo    -> (string,uint64[],uint64,address,address,uint8,uint8,int8) PrecompileLib.sol:334-343
///  - 0x80F accountMarginSummary(uint32 dex, address) -> (int64 accountValue,uint64,uint64,int64) PrecompileLib.sol:264-273,363-368
///  - 0x811 supplied: NOT present in lib/hyper-evm-lib; layout taken from the contest template only (mock-only).
contract ReviewA is ABase {
    uint32 constant PERP = 3;
    uint32 constant SPOT = 150;
    uint32 constant PAIR = 10107;

    function _mp(address a) internal pure returns (A_MockPrecompile) {
        return A_MockPrecompile(payable(a));
    }

    function _addAsset() internal {
        vm.prank(admin);
        config.addTradeableAsset(MonetrixConfig.TradeableAsset({perpIndex: PERP, spotIndex: SPOT, spotPairAssetId: PAIR}));
    }

    function _mockAssetMeta(uint64 pxRaw) internal {
        PrecompileReader.TokenInfo memory ti = PrecompileReader.TokenInfo({
            name: "TKN",
            spots: new uint64[](0),
            deployerTradingFeeShare: 0,
            deployer: address(0),
            evmContract: address(0),
            szDecimals: 2,
            weiDecimals: 8,
            evmExtraWeiDecimals: 0
        });
        _mp(HyperCoreConstants.PRECOMPILE_TOKEN_INFO).setResponse(abi.encode(SPOT), abi.encode(ti));
        PrecompileReader.PerpAssetInfo memory pi =
            PrecompileReader.PerpAssetInfo({coin: "TKN", marginTableId: 0, szDecimals: 2, maxLeverage: 10, onlyIsolated: false});
        _mp(HyperCoreConstants.PRECOMPILE_PERP_ASSET_INFO).setResponse(abi.encode(PERP), abi.encode(pi));
        _mp(HyperCoreConstants.PRECOMPILE_ORACLE_PX).setResponse(abi.encode(PERP), abi.encode(pxRaw));
    }

    function _mockSpot(address acct, uint64 token, uint64 total, uint64 hold) internal {
        _mp(HyperCoreConstants.PRECOMPILE_SPOT_BALANCE).setResponse(abi.encode(acct, token), abi.encode(total, hold, uint64(0)));
    }

    function _mockSupplied(address acct, uint64 token, uint64 amt) internal {
        _mp(HyperCoreConstants.PRECOMPILE_SUPPLIED_BALANCE).setResponse(
            abi.encode(acct, token), abi.encode(uint64(0), uint64(0), uint64(0), amt)
        );
    }

    function _mockAccountValue(address acct, int64 av) internal {
        _mp(HyperCoreConstants.PRECOMPILE_ACCOUNT_MARGIN_SUMMARY).setResponse(
            abi.encode(uint32(0), acct), abi.encode(av, uint64(0), uint64(0), int64(0))
        );
    }

    // ───────────────────────────────────────────────────────────────
    // A01: distributableSurplus subtracts redemption shortfall although the
    // pending-redeem USDM is NOT burned at request time (still in totalSupply).
    // Liability counted twice -> settle blocked by any unfunded requestRedeem.
    function test_A01_pendingRedeemDoubleCountedBlocksSettle() public {
        _deposit(user1, 1000e6);
        usdc.mint(address(vault), 10e6); // realised profit sits in vault
        vm.warp(block.timestamp + 1 days);
        assertEq(accountant.surplus(), int256(10e6));

        // untrusted user requests redeem; USDM moved to vault, not burned
        _requestRedeem(user1, 500e6);
        assertEq(usdm.totalSupply(), 1000e6, "supply still includes pending redeem");
        assertEq(accountant.surplus(), int256(10e6), "real surplus unchanged");
        assertEq(accountant.distributableSurplus(), int256(10e6) - int256(500e6), "liability subtracted twice");

        vm.prank(operator);
        vm.expectRevert(bytes("Accountant: no distributable surplus"));
        vault.settle(300_000);

        // moving USDC vault->escrow changes nothing economically but unblocks settle
        vm.prank(operator);
        vault.fundRedemptions(0);
        assertEq(accountant.distributableSurplus(), int256(10e6));
        vm.prank(operator);
        vault.settle(300_000);
    }

    // A02: empty-sUSDM reroute (L1-H1 fix) bypassed by a 1 USDM front-run stake.
    function test_A02_emptySusdmFrontrunCapturesUserShare() public {
        _deposit(user1, 100_000e6);
        usdc.mint(address(vault), 100e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.settle(30e6);
        assertEq(susdm.totalSupply(), 0, "nobody staked during the period");

        // attacker front-runs distributeYield
        _deposit(user2, 100e6);
        _stake(user2, 1e6);

        vm.prank(operator);
        vault.distributeYield();

        uint256 shares = susdm.balanceOf(user2);
        uint256 assets = susdm.convertToAssets(shares);
        assertGt(assets, 21e6, "1 USDM stake captured ~all 21 USDM user share");
        assertEq(usdc.balanceOf(foundation), 6e6, "foundation got 6 instead of 27 (rerouted share)");

        vm.prank(user2);
        uint256 id = susdm.cooldownShares(shares);
        vm.warp(block.timestamp + 3 days);
        uint256 before = usdm.balanceOf(user2);
        vm.prank(user2);
        susdm.claimUnstake(id);
        assertGt(usdm.balanceOf(user2) - before, 21e6);
    }

    // A03: pauseOperator does not freeze the Accountant's operator functions.
    function test_A03_pauseOperatorDoesNotFreezeAccountantOperatorFns() public {
        vm.prank(admin);
        vault.pauseOperator();
        vm.prank(operator);
        vm.expectRevert(bytes("operator paused"));
        vault.depositToHLP(1e6);

        vm.prank(operator);
        accountant.addMultisigSupplyToken(0);
        assertEq(accountant.multisigSuppliedLength(), 1, "operator mutated registry while operator-paused");
        vm.prank(operator);
        accountant.removeSuppliedEntry(true, 0);
        assertEq(accountant.multisigSuppliedLength(), 0);
    }

    // A04: README says UPGRADER can replace all 9 proxies incl. ACL; code gates ACL upgrade on DEFAULT_ADMIN.
    function test_A04_aclUpgradeNotGatedByUpgrader() public {
        address upg = address(0x5EED);
        vm.startPrank(admin);
        acl.grantRole(acl.UPGRADER(), upg);
        vm.stopPrank();
        address aclImpl = address(new MonetrixAccessController());
        address vImpl = address(new MonetrixVault());

        vm.prank(upg);
        vault.upgradeToAndCall(vImpl, "");

        vm.prank(upg);
        vm.expectRevert();
        acl.upgradeToAndCall(aclImpl, "");
    }

    // A05: sUSDM overrides decimals() to 6 but keeps _decimalsOffset 6 -> 1 USDM = 1,000,000 sUSDM.
    function test_A05_susdmDecimalsMismatch() public {
        _deposit(user1, 100e6);
        _stake(user1, 1e6);
        assertEq(susdm.decimals(), 6);
        assertEq(susdm.balanceOf(user1), 1e12, "1 USDM -> 1e12 units = 1,000,000 sUSDM at 6 decimals");
    }

    // A06: Gate 4 cap scales with elapsed since last settle without bound -> whole year of APR in one settle.
    function test_A06_gate4CapAccumulatesOverGap() public {
        _deposit(user1, 1_000_000e6);
        usdc.mint(address(vault), 200_000e6);
        vm.warp(block.timestamp + 365 days);
        vm.prank(operator);
        vault.settle(120_000e6);
        assertEq(accountant.totalSettledYield(), 120_000e6, "12% of supply declared in one settle");
    }

    // A07: USDC sent straight to YieldEscrow is distributed without passing any settle gate.
    function test_A07_yieldEscrowDonationBypassesGates() public {
        _deposit(user1, 1000e6);
        _stake(user1, 1000e6);
        vm.prank(user2);
        usdc.transfer(address(yieldEscrow), 1000e6);
        vm.prank(operator);
        vault.distributeYield();
        assertEq(accountant.totalSettledYield(), 0, "distributed with no settle");
        assertGt(susdm.totalAssets(), 1000e6);
    }

    // A07b: donation pushes userShare above maxYieldPerInjection -> distributeYield reverts (also legit yield).
    function test_A07b_yieldEscrowDonationDoSDistribute() public {
        _deposit(user1, 100_000e6);
        _stake(user1, 100_000e6);
        usdc.mint(address(vault), 100e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.settle(3e6);
        address att = address(0xBAD);
        usdc.mint(att, 1_430_000e6);
        vm.prank(att);
        usdc.transfer(address(yieldEscrow), 1_430_000e6);
        vm.prank(operator);
        vm.expectRevert(bytes("sUSDM: yield exceeds max"));
        vault.distributeYield();
    }

    // A08: yield bridged back from L1 and re-bridged by keeperBridge is booked as principal.
    function test_A08_yieldRebridgeInflatesOutstandingPrincipal() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        assertEq(vault.outstandingL1Principal(), 1000e6);
        _mockSpot(address(vault), 0, 1010e6 * 100, 0); // L1 holds principal + 10 yield
        assertEq(vault.yieldShortfall(), 10e6);
        vm.prank(operator);
        vault.bridgeYieldFromL1(10e6);
        // L1->EVM arrival (CoreWriter is a no-op in this setup)
        usdc.mint(address(vault), 10e6);
        _mockSpot(address(vault), 0, 1000e6 * 100, 0);
        vm.warp(block.timestamp + 6 hours);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        assertEq(vault.outstandingL1Principal(), 1010e6, "yield counted as principal");
    }

    // A09: hedge/repair orders carry no price bound; operator can send spot buy at uint64.max / perp short at 1.
    function test_A09_operatorHedgeNoPriceBound() public {
        _addAsset();
        vm.recordLogs();
        vm.prank(operator);
        vault.executeHedge(
            1,
            ActionEncoder.HedgeParams({
                spotAsset: PAIR,
                perpAsset: PERP,
                size: 1e8,
                spotPrice: type(uint64).max,
                perpPrice: 1,
                cloid: 0,
                tif: 3,
                spotReduceOnly: false,
                perpReduceOnly: false
            })
        );
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 sent;
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].emitter == HyperCoreConstants.CORE_WRITER) sent++;
        }
        assertEq(sent, 2, "both legs dispatched at absurd prices");
        vm.prank(operator);
        vault.repairHedge(
            1,
            ActionEncoder.RepairParams({
                asset: PAIR, isPerp: false, isBuy: false, reduceOnly: false, size: type(uint64).max, price: 1, residualBps: 0, cloid: 0, tif: 3
            })
        );
    }

    // A10: Governor swapping RedeemEscrow strands pending claims and old escrow USDC.
    function test_A10_setRedeemEscrowStrandsClaims() public {
        _deposit(user1, 1000e6);
        uint256 id = _requestRedeem(user1, 500e6);
        vm.prank(operator);
        vault.fundRedemptions(0);
        assertEq(usdc.balanceOf(address(redeemEscrow)), 500e6);

        RedeemEscrow re2 = RedeemEscrow(
            address(
                new ERC1967Proxy(
                    address(new RedeemEscrow()),
                    abi.encodeCall(RedeemEscrow.initialize, (address(usdc), address(vault), address(acl)))
                )
            )
        );
        // untrusted caller cannot do it
        vm.prank(user2);
        vm.expectRevert();
        vault.setRedeemEscrow(address(re2));

        vm.prank(admin);
        vault.setRedeemEscrow(address(re2));
        vm.warp(block.timestamp + 3 days);
        vm.prank(user1);
        vm.expectRevert();
        vault.claimRedeem(id);
        vm.prank(operator);
        vm.expectRevert();
        vault.reclaimFromRedeemEscrow(500e6);
        assertEq(usdc.balanceOf(address(redeemEscrow)), 500e6, "old escrow USDC stranded");
    }

    // A11: redemption pool not earmarked: a later requester takes USDC funded for an earlier one.
    function test_A11_claimNotFifo() public {
        _deposit(user1, 1000e6);
        _deposit(user2, 1000e6);
        uint256 id1 = _requestRedeem(user1, 500e6);
        vm.warp(block.timestamp + 1 hours);
        uint256 id2 = _requestRedeem(user2, 500e6);
        vm.prank(operator);
        vault.fundRedemptions(500e6); // enough for the first request only
        vm.warp(block.timestamp + 3 days + 1 hours);
        vm.prank(user2);
        vault.claimRedeem(id2);
        vm.prank(user1);
        vm.expectRevert(bytes("RedeemEscrow: insufficient liquidity"));
        vault.claimRedeem(id1);
    }

    // A12: yieldShortfall uses surplus (not distributableSurplus) -> yield bridge allowed though settle impossible.
    function test_A12_yieldShortfallIgnoresRedemptionShortfall() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        _mockSpot(address(vault), 0, 1010e6 * 100, 0);
        _requestRedeem(user1, 500e6);
        assertLt(accountant.distributableSurplus(), 0);
        assertEq(vault.yieldShortfall(), 10e6);
        vm.prank(operator);
        vault.bridgeYieldFromL1(10e6);
    }

    // A13: sUSDM.maxDeposit reports uncapped while USDM is paused (deposit reverts) - EIP-4626 max* rule.
    function test_A13_maxDepositNonZeroWhenUsdmPaused() public {
        _deposit(user1, 100e6);
        vm.prank(user1);
        usdm.approve(address(susdm), 100e6);
        vm.prank(admin);
        usdm.pause();
        assertEq(susdm.maxDeposit(user1), type(uint256).max);
        vm.prank(user1);
        vm.expectRevert();
        susdm.deposit(100e6, user1);
    }

    // A14: sendSpotSend applies the USDC x100 factor to ANY token.  A15: "sendBridgeToL1" actually sends L1->EVM.
    function test_A14_A15_encoderUnitsAndNaming() public {
        A_EncoderHarness h = new A_EncoderHarness();
        vm.recordLogs();
        h.spotSend(address(0x1234), 150, 7);
        h.bridgeToL1(5e6);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes memory a1 = abi.decode(logs[0].data, (bytes));
        bytes memory a2 = abi.decode(logs[1].data, (bytes));
        (address d1, uint64 t1, uint64 amt1) = abi.decode(_slice(a1, 4), (address, uint64, uint64));
        assertEq(d1, address(0x1234));
        assertEq(t1, 150);
        assertEq(amt1, 700, "non-USDC token amount scaled by USDC factor 100");
        (address d2,,,,, uint64 amt2) = abi.decode(_slice(a2, 4), (address, address, uint32, uint32, uint64, uint64));
        assertEq(d2, HyperCoreConstants.USDC_SYSTEM_ADDRESS, "sendBridgeToL1 targets the EVM system address (L1->EVM)");
        assertEq(amt2, 5e8);
    }

    function _slice(bytes memory b, uint256 from) internal pure returns (bytes memory out) {
        out = new bytes(b.length - from);
        for (uint256 i; i < out.length; i++) out[i] = b[i + from];
    }

    // A16 (mock-only): with PM on, the same hedge token is valued from 0x801 AND 0x811.
    function test_A16_spotAndSuppliedHedgeBothCounted() public {
        _addAsset();
        _mockAssetMeta(1e6); // $100 at szDecimals 2
        _mockSpot(address(vault), SPOT, 1e8, 0); // 1 token
        _mockSupplied(address(vault), SPOT, 1e8);
        assertEq(accountant.totalBackingSigned(), int256(100e6));
        vm.prank(admin);
        vault.setPmEnabled(true);
        vm.prank(operator);
        vault.executeHedge(
            1,
            ActionEncoder.HedgeParams({
                spotAsset: PAIR, perpAsset: PERP, size: 1e8, spotPrice: 1e10, perpPrice: 1e10, cloid: 0, tif: 3,
                spotReduceOnly: false, perpReduceOnly: false
            })
        );
        assertEq(accountant.totalBackingSigned(), int256(200e6), "token valued twice");
    }

    // A17: removing a tradeable asset drops its L1 holdings from backing (governor-only).
    function test_A17_removeTradeableAssetDropsBacking() public {
        _addAsset();
        _mockAssetMeta(1e6);
        _mockSpot(address(vault), SPOT, 1e8, 0);
        assertEq(accountant.totalBackingSigned(), int256(100e6));
        vm.prank(user2);
        vm.expectRevert();
        config.removeTradeableAsset(PERP);
        vm.prank(admin);
        config.removeTradeableAsset(PERP);
        assertEq(accountant.totalBackingSigned(), 0, "held asset no longer counted");
    }

    // A18: multisig supplied registry survives setMultisigVault -> entries applied to the new account.
    function test_A18_multisigRegistrySurvivesVaultSwap() public {
        vm.prank(admin);
        vault.setMultisigVault(address(0x111));
        vm.prank(operator);
        accountant.addMultisigSupplyToken(0);
        vm.prank(user2);
        vm.expectRevert();
        vault.setMultisigVault(address(0x222));
        vm.prank(admin);
        vault.setMultisigVault(address(0x222));
        assertEq(accountant.multisigSuppliedLength(), 1, "stale registry applied to new multisig");
        // strict 0x811 read of new account: fail-closed on short response
        _mp(HyperCoreConstants.PRECOMPILE_SUPPLIED_BALANCE).setResponse(abi.encode(address(0x222), uint64(0)), hex"00");
        vm.expectRevert(bytes("PrecompileReader: supplied balance read failed"));
        accountant.totalBackingSigned();
    }

    // A19: INV-4 equality broken by a direct USDM donation to sUSDMEscrow.
    function test_A19_inv4BrokenByDonation() public {
        _deposit(user1, 100e6);
        vm.prank(user1);
        usdm.transfer(address(unstakeEscrow), 1);
        assertEq(susdm.totalPendingClaims(), 0);
        assertEq(usdm.balanceOf(address(unstakeEscrow)), 1);
    }

    // A20: dust staker supply -> ~half of the injected user yield is owned by virtual shares (unclaimable).
    function test_A20_dustSupplyYieldLost() public {
        _deposit(user1, 100_000e6);
        usdc.mint(address(vault), 100e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.settle(30e6);
        _deposit(user2, 100e6);
        _stake(user2, 1); // 1 wei USDM
        vm.prank(operator);
        vault.distributeYield();
        uint256 shares = susdm.balanceOf(user2);
        vm.prank(user2);
        uint256 id = susdm.cooldownShares(shares);
        vm.warp(block.timestamp + 3 days);
        vm.prank(user2);
        susdm.claimUnstake(id);
        assertEq(susdm.totalSupply(), 0);
        assertGt(susdm.totalAssets(), 10e6, "~10.5 USDM of yield left with no owner");
    }

    // A21: _sendL1Bridge counts spot `total` incl. `hold` as available.
    function test_A21_bridgeCheckCountsHeldUsdc() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        _requestRedeem(user1, 500e6);
        _mockSpot(address(vault), 0, 500e6 * 100, 500e6 * 100); // all on hold
        vm.prank(operator);
        vault.bridgePrincipalFromL1(500e6); // passes the "L1 USDC insufficient" guard
        assertEq(vault.outstandingL1Principal(), 500e6);
    }

    // A22 (did-not-replay expected): HLP lock is ms; check is correct.
    function test_A22_hlpLockUnit_noReplay() public {
        _mp(HyperCoreConstants.PRECOMPILE_VAULT_EQUITY).setResponse(
            abi.encode(address(vault), HyperCoreConstants.HLP_VAULT),
            abi.encode(uint64(100e6), uint64((block.timestamp + 3600) * 1000))
        );
        vm.prank(operator);
        vm.expectRevert(bytes("HLP still locked"));
        vault.withdrawFromHLP(1e6);
    }

    // A23: deposit mints 1:1 while backing < supply; early redeemer is paid with new depositor's USDC.
    function test_A23_depositWhenUndercollateralized() public {
        _deposit(user1, 1000e6);
        _mockAccountValue(address(vault), -500e6);
        assertEq(accountant.totalBackingSigned(), int256(500e6));
        _deposit(user2, 1000e6);
        assertEq(usdm.balanceOf(user2), 1000e6);
        uint256 id = _requestRedeem(user1, 1000e6);
        vm.prank(operator);
        vault.fundRedemptions(0);
        vm.warp(block.timestamp + 3 days);
        vm.prank(user1);
        vault.claimRedeem(id);
        assertEq(usdc.balanceOf(user1), 1_000_000e6, "user1 fully repaid");
        assertEq(accountant.totalBackingSigned(), int256(500e6), "user2's 1000 USDM backed by 500");
    }

    // A24 (did-not-replay expected): sUSDMEscrow.deposit (slither arbitrary-send) callable only by sUSDM.
    function test_A24_escrowDepositOnlySusdm_noReplay() public {
        vm.prank(user1);
        vm.expectRevert(sUSDMEscrow.NotSUSDM.selector);
        unstakeEscrow.deposit(1);
    }

    // A25 (did-not-replay expected): distributeYield reentrancy (slither reentrancy-balance) blocked.
    function test_A25_distributeYieldReentrancy_noReplay() public {
        A_ReentrantIF rif = new A_ReentrantIF(vault);
        vm.startPrank(admin);
        config.setInsuranceFund(address(rif));
        acl.grantRole(acl.OPERATOR(), address(rif));
        vm.stopPrank();
        _deposit(user1, 1000e6);
        _stake(user1, 1000e6);
        usdc.mint(address(yieldEscrow), 10e6);
        vm.prank(operator);
        vm.expectRevert();
        vault.distributeYield();
    }

    // A26: spot hedge valued with the perp oracle px and no contract-size factor (k-prefixed perps = 1000 units).
    function test_A26_perpPxNoContractMultiplier() public {
        _addAsset();
        // a "kTKN" perp quoting $100 per 1000 tokens, paired with spot TKN (1 token = $0.10)
        _mockAssetMeta(1e6);
        _mockSpot(address(vault), SPOT, 1000e8, 0); // 1000 tokens, really worth $100
        assertEq(accountant.totalBackingSigned(), int256(100_000e6), "valued at 1000x");
    }

    // A27 (lead attempt): under Portfolio Margin, does 0x80F accountValue already include spot USDC?
    // Code sums both (shown below). Real PM semantics are not modelled anywhere in lib/: the simulator's
    // accountValue is perp-only (lib/hyper-evm-lib/test/simulation/hyper-core/CoreView.sol:215) and has no PM / 0x811.
    function test_A27_pmAccountValuePlusSpot_attempt() public {
        _mockAccountValue(address(vault), int64(100e6));
        _mockSpot(address(vault), 0, 100e6 * 100, 0);
        assertEq(accountant.totalBackingSigned(), int256(200e6), "perp accountValue + spot USDC both added");
    }
}
