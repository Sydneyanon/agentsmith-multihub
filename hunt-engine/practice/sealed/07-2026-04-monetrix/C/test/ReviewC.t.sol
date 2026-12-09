// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ABase, A_MockPrecompile} from "../A/ABase.sol";
import {MonetrixVault} from "../../../src/core/MonetrixVault.sol";
import {HyperCoreConstants} from "../../../src/interfaces/HyperCoreConstants.sol";
import {SimulatorBase} from "../../simulator/SimulatorBase.sol";
import {CoreSimulatorLib} from "@hyper-evm-lib/test/simulation/CoreSimulatorLib.sol";
import {HLConstants} from "@hyper-evm-lib/src/common/HLConstants.sol";

/// Precompile formats relied on by the mocks (real source, lib/hyper-evm-lib/src/PrecompileLib.sol):
///  - 0x801 spotBalance -> (uint64 total, uint64 hold, uint64 entryNtl)  PrecompileLib.sol:293-297
///  - 0x80F accountMarginSummary(uint32 dex,address) -> (int64 accountValue,uint64,uint64,int64) PrecompileLib.sol:264-273
///  - 0x811 supplied: NOT in lib/hyper-evm-lib; layout from the contest template only (mock-only).
///  - L1 dropping a failed CoreWriter action is modelled by the no-op CoreWriter (mock-only):
///    the Vault's own NatSpec at MonetrixVault._sendL1Bridge states "avoids silent L1 drop".
contract ReviewC is ABase {
    function _mp(address a) internal pure returns (A_MockPrecompile) {
        return A_MockPrecompile(payable(a));
    }

    function _mockSpot(address acct, uint64 token, uint64 total, uint64 hold) internal {
        _mp(HyperCoreConstants.PRECOMPILE_SPOT_BALANCE).setResponse(abi.encode(acct, token), abi.encode(total, hold, uint64(0)));
    }

    function _mockSupplied(address acct, uint64 token, uint64 amt) internal {
        _mp(HyperCoreConstants.PRECOMPILE_SUPPLIED_BALANCE).setResponse(
            abi.encode(acct, token), abi.encode(uint64(0), uint64(0), uint64(0), amt)
        );
    }

    // C-S01: under PM, _sendL1Bridge counts 0x811 *supplied* USDC as available for a
    // spot SEND_ASSET; with 0 spot USDC the guard passes and outstandingL1Principal is
    // decremented although the L1 send cannot execute.
    function test_C01_pmSuppliedCountedAsSpotSendable() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        assertEq(vault.outstandingL1Principal(), 1000e6);
        _requestRedeem(user1, 1000e6);

        vm.prank(admin);
        vault.setPmEnabled(true);
        _mockSpot(address(vault), 0, 0, 0); // no spot USDC at all
        _mockSupplied(address(vault), 0, 1000e6 * 100); // all of it supplied in 0x811

        vm.prank(operator);
        vault.bridgePrincipalFromL1(1000e6); // guard passes on supplied balance
        assertEq(vault.outstandingL1Principal(), 0, "principal counter zeroed by a send that cannot execute");
    }

    // C-01 chain (F-19/C-S01 + bank-run + ordinary Operator routine): the dropped send
    // zeroes outstandingL1Principal; the principal is still on L1 (backing counts it), but
    // bridgePrincipalFromL1 AND the Governor emergencyBridgePrincipalFromL1 are now capped
    // at 0 and bridgeYieldFromL1 needs surplus > 0, so the redeemer's claim is stuck.
    function test_C02_droppedSendStrandsRedemptions() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        uint256 id = _requestRedeem(user1, 1000e6);

        // spot USDC exists but is on hold (open hedge spot-buy order)
        _mockSpot(address(vault), 0, 1000e6 * 100, 1000e6 * 100);
        vm.prank(operator);
        vault.bridgePrincipalFromL1(1000e6); // passes guard; L1 drops it (no-op CoreWriter)
        assertEq(vault.outstandingL1Principal(), 0);

        // order cancelled/filled back: USDC free on L1 again, still fully counted as backing
        _mockSpot(address(vault), 0, 1000e6 * 100, 0);
        assertEq(accountant.totalBackingSigned(), int256(1000e6), "principal still on L1");

        vm.warp(block.timestamp + 3 days);
        vm.prank(user1);
        vm.expectRevert(bytes("RedeemEscrow: insufficient liquidity"));
        vault.claimRedeem(id);

        vm.prank(operator);
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.bridgePrincipalFromL1(1);

        vm.prank(admin);
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.emergencyBridgePrincipalFromL1(1);

        assertEq(vault.yieldShortfall(), 0);
        vm.prank(operator);
        vm.expectRevert(bytes("yield shortfall"));
        vault.bridgeYieldFromL1(1000e6);

        // user1 is stuck: 1000 USDM locked in the Vault, 0 USDC received
        assertEq(usdc.balanceOf(user1), 1_000_000e6 - 1000e6, "redeemer received nothing");
    }

    // C-S03: just-in-time staking between settle (yield parked in YieldEscrow, public)
    // and distributeYield captures a pro-rata share of a period it was not staked for.
    // Chained with F-06 (catch-up settle after a gap) the share covers many days of yield.
    function test_C03_jitStakeBetweenSettleAndDistribute() public {
        _deposit(user1, 100_000e6);
        _stake(user1, 100_000e6);
        // 30 days without settle (e.g. paused / blocked by F-01); yield accrued in Vault
        usdc.mint(address(vault), 1_000e6);
        vm.warp(block.timestamp + 30 days);
        vm.prank(operator);
        vault.settle(900e6); // within 12% APR * 30d cap on 100k supply (~986)

        // attacker sees YieldEscrow balance and stakes the same size just before distributeYield
        _deposit(user2, 100_000e6);
        _stake(user2, 100_000e6);
        vm.prank(operator);
        vault.distributeYield(); // userShare = 630

        uint256 a1 = susdm.convertToAssets(susdm.balanceOf(user1)) - 100_000e6;
        uint256 a2 = susdm.convertToAssets(susdm.balanceOf(user2)) - 100_000e6;
        assertApproxEqAbs(a1, 315e6, 1e6, "honest 30-day staker gets half of the 630");
        assertApproxEqAbs(a2, 315e6, 1e6, "JIT staker gets the other half");

        vm.startPrank(user2);
        uint256 rid = susdm.cooldownShares(susdm.balanceOf(user2));
        vm.stopPrank();
        vm.warp(block.timestamp + 3 days);
        vm.prank(user2);
        susdm.claimUnstake(rid);
        assertGt(usdm.balanceOf(user2), 100_314e6, "attacker exits with ~315 USDM for a 3-day lock");
    }

    // C-S07 (chain link check, expected NOT to replay): can an untrusted user keep settle blocked
    // (F-01) long enough to make yield lumpy for C-03? One ordinary fundRedemptions unblocks it.
    function test_C07_redeemGriefCannotKeepSettleBlocked_noReplay() public {
        _deposit(user1, 100_000e6);
        usdc.mint(address(vault), 100e6); // real surplus 100
        _deposit(user2, 1_000e6);
        _requestRedeem(user2, 1_000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vm.expectRevert(bytes("Accountant: no distributable surplus"));
        vault.settle(20e6);
        vm.prank(operator);
        vault.fundRedemptions(0); // routine action, Vault EVM USDC suffices
        vm.prank(operator);
        vault.settle(20e6); // unblocked in the same block
        assertEq(accountant.totalSettledYield(), 20e6);
    }

    // C-S05: keeperBridge(Multisig) books principal into outstandingL1Principal although
    // the principal now sits on the multisig's L1 account, which bridgePrincipalFromL1
    // (Vault L1 account only) can never reach.
    function test_C05_multisigBridgeBookedAsVaultPrincipal() public {
        address ms = address(0xA5A5);
        vm.startPrank(admin);
        vault.setMultisigVault(ms);
        vault.setMultisigVaultEnabled(true);
        vm.stopPrank();
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Multisig);
        assertEq(vault.outstandingL1Principal(), 1000e6, "counted as Vault principal");
        _mockSpot(ms, 0, 1000e6 * 100, 0);
        _requestRedeem(user1, 1000e6);
        vm.prank(operator);
        vm.expectRevert(bytes("L1 USDC insufficient (unwind hedge or wait for settlement)"));
        vault.bridgePrincipalFromL1(1000e6);
    }
}

/// Simulator-backed (way 1: real HyperCore simulator from lib/hyper-evm-lib/test/simulation).
contract ReviewCSim is SimulatorBase {
    function setUp() public {
        setUpSimulator();
    }

    // C-S04: no Operator path moves USDC between spot and perp (no usdClassTransfer in
    // ActionEncoder). depositToHLP from spot USDC fails on L1 (CoreExecution.sol:490-493 needs
    // perpBalance); HLP withdrawals land in the perp balance (CoreExecution.sol:505-507), but
    // _sendL1Bridge only reads spot (0x801) -> principal cannot be bridged back to pay
    // redemptions without a Governor emergencyRawAction (24h).
    function test_C04_hlpProceedsStuckInPerp() public {
        _deposit(user1, 1000e6);
        vm.warp(block.timestamp + 1 days);
        // CoreDepositWallet is not etched in offline mode: stub the call, then move the USDC to L1 spot
        vm.mockCall(HLConstants.CORE_DEPOSIT_WALLET, abi.encodeWithSignature("depositFor(address,uint256,uint32)"), "");
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
        deal(address(usdc), address(vault), 0);
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 1000e8);
        assertEq(vault.outstandingL1Principal(), 1000e6);

        // Operator deposit to HLP from spot USDC fails on L1 (needs perp balance)
        vm.prank(operator);
        vault.depositToHLP(500e6);
        CoreSimulatorLib.nextBlock(true); // the L1 action fails
        assertEq(_readSpot(address(vault), 0), 1000e8);

        // Say the USDC reached HLP (Governor raw usdClassTransfer); after lock, Operator withdraws
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 0);
        CoreSimulatorLib.forceVaultEquity(address(vault), HLP, 1000e6, uint64(1000)); // lock long expired
        vm.prank(operator);
        vault.withdrawFromHLP(1000e6);
        CoreSimulatorLib.nextBlock();
        (uint64 eq,) = _readVaultEquity();
        assertEq(eq, 0, "left HLP");
        assertEq(_readSpot(address(vault), 0), 0, "nothing in spot: proceeds sit in perp balance");

        vm.startPrank(user1);
        usdm.approve(address(vault), 1000e6);
        vault.requestRedeem(1000e6);
        vm.stopPrank();
        vm.prank(operator);
        vm.expectRevert(bytes("L1 USDC insufficient (unwind hedge or wait for settlement)"));
        vault.bridgePrincipalFromL1(1000e6);
        vm.prank(admin);
        vm.expectRevert(bytes("L1 USDC insufficient (unwind hedge or wait for settlement)"));
        vault.emergencyBridgePrincipalFromL1(1000e6);
    }

    // Lead A-S27 / F-59 fresh attempt, way 1 (real simulator): it has no Portfolio Margin and
    // no 0x811, and its 0x80F handler decodes a bare address (PrecompileSim.sol:98-100) while the
    // real call shape is (uint32 dex, address) (PrecompileLib.sol:264-270, used by the Accountant),
    // so the Vault's accountValue reads as account 0. Asserted here: forced perp balance is invisible.
    function test_C_lead_pmAccountValue_attempt() public {
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 100e8);
        CoreSimulatorLib.forcePerpBalance(address(vault), 100e6);
        (bool ok, bytes memory r) = HyperCoreConstants.PRECOMPILE_ACCOUNT_MARGIN_SUMMARY.staticcall(abi.encode(uint32(0), address(vault)));
        assertTrue(ok);
        (int64 av,,,) = abi.decode(r, (int64, uint64, uint64, int64));
        assertEq(av, 0, "simulator cannot show the Vault perp account value");
        assertEq(accountant.totalBackingSigned(), int256(100e6), "only spot counted in simulator");
    }
}
