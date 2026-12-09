// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "../../simulator/SimulatorBase.sol";
import {MockCoreDepositWallet} from "../../mocks/MockCoreDepositWallet.sol";
import {PrecompileLib} from "@hyper-evm-lib/src/PrecompileLib.sol";

/// Chain reviewer D — tests on the REAL HyperCore simulator shipped in lib/hyper-evm-lib
/// (drop rule v3, way 1). Only the EVM-side CoreDepositWallet is a mock (it just pulls USDC);
/// the L1 credit it would cause is applied with CoreSimulatorLib.forceSpotBalance.
contract ReviewDSim is SimulatorBase {
    function setUp() public {
        setUpSimulator();
        CoreSimulatorLib.setRevertOnFailure(false); // real L1 drops failing actions silently
        MockCoreDepositWallet w = new MockCoreDepositWallet(address(usdc));
        vm.etch(HLConstants.CORE_DEPOSIT_WALLET, address(w).code);
        vm.warp(vm.getBlockTimestamp() + 1 days);
    }

    /// @dev external frame: via_ir caches block.timestamp inside one call frame, and
    ///      CoreSimulatorLib.nextBlock() warps relative to it.
    function extNext() external {
        CoreSimulatorLib.nextBlock();
    }

    function _bridgeAllToL1(uint256 amt) internal {
        _deposit(user1, amt);
        vm.prank(operator);
        vault.keeperBridge(MonetrixVault.BridgeTarget.Vault);
    }

    function _registerUsdcEvm() internal {
        PrecompileLib.TokenInfo memory ti = PrecompileLib.TokenInfo({
            name: "USDC",
            spots: new uint64[](0),
            deployerTradingFeeShare: 0,
            deployer: address(0),
            evmContract: address(usdc),
            szDecimals: 8,
            weiDecimals: 8,
            evmExtraWeiDecimals: -2
        });
        hyperCore.registerTokenInfo(0, ti);
    }

    // D04: the Vault bridges USDC into the L1 SPOT class (depositFor(..., SPOT_DEX)) and has
    // no USD class transfer action (HLConstants.USD_CLASS_TRANSFER_ACTION = 7 is absent from
    // ActionEncoder). HLP deposits draw from the PERP class (CoreExecution.sol:executeVaultTransfer
    // `if (action.usd <= _accounts[sender].perpBalance)`), HLP withdrawals return to the PERP class
    // (`_accounts[sender].perpBalance += action.usd`), and _sendL1Bridge only looks at SPOT USDC.
    function test_D04_sim_noUsdClassTransfer_hlpProceedsStuckInPerpClass() public {
        _bridgeAllToL1(1000e6);
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 1000e8); // L1 credit, spot class

        // (1) Operator's HLP deposit is dropped by L1: nothing in the perp class
        vm.prank(operator);
        vault.depositToHLP(1000e6);
        this.extNext();
        (uint64 eq,) = _readVaultEquity();
        assertEq(eq, 0, "HLP deposit silently dropped");
        assertEq(_readSpot(address(vault), 0), 1000e8, "USDC still in spot class");

        // (2) Suppose the USDC reached the perp class some other way (Governor raw action)
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 0);
        CoreSimulatorLib.forcePerpBalance(address(vault), 1000e6);
        vm.prank(operator);
        vault.depositToHLP(1000e6);
        this.extNext();
        (eq,) = _readVaultEquity();
        assertEq(eq, 1000e6, "in HLP");

        vm.warp(vm.getBlockTimestamp() + 2 days);
        vm.prank(operator);
        vault.withdrawFromHLP(1000e6);
        this.extNext();
        (eq,) = _readVaultEquity();
        assertEq(eq, 0, "withdrawn from HLP");
        assertEq(_readSpot(address(vault), 0), 0, "nothing in spot class");
        assertEq(hyperCore.readPerpBalance(address(vault)), 1000e6, "1000 USDC sits in the L1 perp class");

        // bank run: user redeems, operator cannot bring the USDC back
        vm.startPrank(user1);
        usdm.approve(address(vault), 1000e6);
        uint256 id = vault.requestRedeem(1000e6);
        vm.stopPrank();

        vm.prank(operator);
        vm.expectRevert(bytes("L1 USDC insufficient (unwind hedge or wait for settlement)"));
        vault.bridgePrincipalFromL1(1000e6);

        vm.warp(vm.getBlockTimestamp() + 3 days);
        vm.prank(user1);
        vm.expectRevert(bytes("RedeemEscrow: insufficient liquidity"));
        vault.claimRedeem(id);
    }

    // D06 (fresh attempt on first-pass lead A-S27): in the lib simulator 0x80F accountValue is
    // perp-only (CoreView.sol:_previewAccountMarginSummary uses _accounts[sender].perpBalance),
    // so spot USDC is NOT double counted in standard mode. The simulator has no Portfolio
    // Margin / unified-account mode, so the PM question stays open.
    function test_D06_sim_pmAccountValue_attempt() public {
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 1000e8);
        assertEq(accountant.totalBackingSigned(), int256(1000e6), "standard mode: counted once");
        CoreSimulatorLib.forcePerpBalance(address(vault), 500e6);
        // STOPPED HERE: PrecompileSim.sol:98-100 decodes the 0x80F calldata as (address) while the
        // protocol (and PrecompileLib) send (uint32 dex, address user) -> the simulator answers for
        // address(0), so the Vault's perp accountValue always reads 0 in the simulator.
        assertEq(accountant.totalBackingSigned(), int256(1000e6), "simulator cannot return the vault's perp accountValue");
    }

    // D11: bridgePrincipalFromL1's bounds (shortfall, L1 spot USDC) do not net sends that are
    // already in flight. Two calls in the same block (retry / second Operator key) both pass;
    // L1 executes one and drops the other, but outstandingL1Principal is decremented twice.
    function test_D11_sim_duplicateBridgeSameBlock_counterDrift() public {
        _registerUsdcEvm();
        _bridgeAllToL1(1000e6);
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 500e8); // 500 idle in spot
        CoreSimulatorLib.forcePerpBalance(address(vault), 500e6); // 500 deployed as perp margin

        vm.startPrank(user1);
        usdm.approve(address(vault), 500e6);
        vault.requestRedeem(500e6);
        vm.stopPrank();

        vm.startPrank(operator);
        vault.bridgePrincipalFromL1(500e6);
        vault.bridgePrincipalFromL1(500e6); // same block: same shortfall, same L1 read
        vm.stopPrank();
        this.extNext();

        assertEq(usdc.balanceOf(address(vault)), 500e6, "only one send executed on L1");
        assertEq(vault.outstandingL1Principal(), 0, "counter decremented twice");
        assertEq(hyperCore.readPerpBalance(address(vault)), 500e6, "500 principal still on L1");

        // the remaining 500 principal can no longer be bridged by Operator or Governor
        vm.prank(operator);
        vault.fundRedemptions(0);
        vm.startPrank(user1);
        usdm.approve(address(vault), 500e6);
        vault.requestRedeem(500e6);
        vm.stopPrank();
        vm.prank(operator);
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.bridgePrincipalFromL1(500e6);
        vm.prank(admin);
        vm.expectRevert(bytes("invalid bridge amount"));
        vault.emergencyBridgePrincipalFromL1(500e6);
    }

    // D10 (attempt): lib/hyper-evm-lib/src/CoreWriterLib.sol:89 says a contract bridging a
    // non-HYPE token Core->EVM "must hold some HYPE on core (enough to cover the transfer gas),
    // otherwise sendAsset will fail". The Vault has no way to acquire HYPE on core. The simulator
    // does not model that gas requirement: the bridge succeeds with zero HYPE.
    function test_D10_sim_bridgeWithoutHypeGas_attempt() public {
        _registerUsdcEvm();
        _bridgeAllToL1(1000e6);
        CoreSimulatorLib.forceSpotBalance(address(vault), 0, 1000e8);
        vm.startPrank(user1);
        usdm.approve(address(vault), 500e6);
        vault.requestRedeem(500e6);
        vm.stopPrank();
        assertEq(_readSpot(address(vault), 150), 0, "no HYPE on core");
        vm.prank(operator);
        vault.bridgePrincipalFromL1(500e6);
        this.extNext();
        // simulator: arrives even with no HYPE -> the real-chain requirement is not modelled
        assertEq(usdc.balanceOf(address(vault)), 500e6, "simulator bridges without HYPE gas");
    }
}
