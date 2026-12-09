// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

import { P2Base } from "./P2Base.sol";
import { PriceOracle } from "../../contracts/oracle/PriceOracle.sol";
import { MockChainlinkPriceFeed } from "../mocks/MockChainlinkPriceFeed.sol";
import { IVault as ISymVault } from "@symbioticfi/core/src/interfaces/vault/IVault.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { console } from "forge-std/console.sol";

interface IDSR {
    function rewardsLength(address token, address network) external view returns (uint256);
    function setAdminFee(uint256 adminFee) external;
    function claimRewards(address recipient, address token, bytes calldata data) external;
}

// All tests here use the REAL Symbiotic Vault / NetworkRestakeDelegator / Slasher / BurnerRouter /
// DefaultStakerRewards (precompiled artifacts from node_modules) and the REAL Cap SymbioticNetworkMiddleware.
contract P2SymbioticTest is P2Base {
    address a0;
    address a1;

    function setUp() public {
        _setUpReal(2, 1000);
        a0 = ragents[0];
        a1 = ragents[1];
        _restake(restaker, 10e18); // 10 WETH @ $2600 = $26,000
        _timeTravel(2 days);
    }

    function _borrow(address a, uint256 amt) internal {
        vm.prank(a);
        lender.borrow(address(usdc), amt, a);
    }

    // D-S12: both agents on ONE NetworkRestake vault each get the full $26,000 as coverage.
    // Both borrow $12,000 (=$24,000 against $26,000 stake). After a drop to $1200 the single stake
    // ($12,000) is slashed for agent0; agent1's $12,000 debt is left with no collateral.
    function test_DS12_sharedStake_doubleCounted_badDebt() public {
        assertEq(delegation.coverage(a0), 26_000e8);
        assertEq(delegation.coverage(a1), 26_000e8); // same 10 WETH counted twice
        _borrow(a0, 12_000e6);
        _borrow(a1, 12_000e6);
        _timeTravel(1 hours);
        _setAssetOraclePrice(address(weth), 1200e8);

        usdc.mint(liq, 30_000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), type(uint256).max);
        lender.liquidate(a0, address(usdc), type(uint256).max);
        vm.stopPrank();
        uint256 wethToLiq = weth.balanceOf(liq);
        console.log("WETH slashed for agent0", wethToLiq);
        console.log("vault activeStake left", ISymVault(sv.vault).activeStake());
        console.log("agent1 debt", lender.debt(a1, address(usdc)));
        console.log("agent1 coverage", delegation.coverage(a1));
        assertGt(wethToLiq, 9.9e18);
        assertLt(ISymVault(sv.vault).activeStake(), 0.1e18);
        assertGt(lender.debt(a1, address(usdc)), 12_000e6);
        // Lender still believes agent1 has ~ $12,000 slashable (historical stake, per-operator cumulative slash)
        assertGt(delegation.slashableCollateral(a1), 11_000e8);
        // but a liquidation of agent1 cannot get it: Symbiotic slashes what is left (~0) and the
        // middleware still tries to transfer the requested amount -> revert
        vm.prank(liq);
        vm.expectRevert();
        lender.liquidate(a1, address(usdc), 2000e6);
    }

    // A-S21 / C-S08 / D-S15: middleware.slash ignores ISlasher.slash's return value.
    // agent0 slash takes ~5.8 WETH; agent1 liquidation requests ~5 WETH, real Symbiotic only has ~4.2 WETH
    // left -> slashes 4.2 WETH, burner router forwards 4.2 WETH, middleware transfers 5 WETH -> revert.
    // If the middleware holds any stray WETH, that stray balance pays the difference instead.
    function test_AS21_slashReturnIgnored() public {
        _borrow(a0, 12_000e6);
        _borrow(a1, 12_000e6);
        _timeTravel(1 hours);
        _setAssetOraclePrice(address(weth), 1200e8); // stake now $12,000
        usdc.mint(liq, 30_000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), type(uint256).max);
        lender.liquidate(a0, address(usdc), 7000e6);
        uint256 got0 = weth.balanceOf(liq);
        uint256 left = ISymVault(sv.vault).activeStake();
        console.log("slashed for a0", got0, "left in vault", left);
        vm.expectRevert(); // ERC20InsufficientBalance in middleware after Symbiotic slashed less
        lender.liquidate(a1, address(usdc), 6000e6);
        vm.stopPrank();

        // stray WETH in the middleware (1 WETH) is used to pay the gap
        MockERC20Like(address(weth)).mint(address(mwr), 1e18);
        vm.prank(liq);
        lender.liquidate(a1, address(usdc), 6000e6);
        uint256 got1 = weth.balanceOf(liq) - got0;
        console.log("liquidator got for a1", got1, "vault slashed", left - ISymVault(sv.vault).activeStake());
        assertGt(got1, left - ISymVault(sv.vault).activeStake()); // paid more than Symbiotic slashed
        assertLt(weth.balanceOf(address(mwr)), 1e18);
    }

    // C-S05: +1 wei on every slash (liquidator receives floor(share)+1 collateral wei)
    function test_CS05_plusOneWeiPerSlash() public {
        _borrow(a0, 1000e6);
        uint48 ts = delegation.slashTimestamp(a0);
        uint256 slashable = delegation.slashableCollateral(a0); // 26_000e8
        uint256 amount = 1000e8;
        uint256 share = amount * 1e18 / slashable;
        uint256 floorColl = 10e18 * share / 1e18;
        vm.prank(address(lender));
        delegation.slash(a0, liq, amount);
        assertEq(weth.balanceOf(liq), floorColl + 1);
        ts;
    }

    // D-S11: restaker withdraws right after the borrow: coverage 0 at once (no bonus), and after ~2
    // delegation epochs (1 day each) nothing is slashable although the 10 WETH sit in Symbiotic's
    // withdrawal queue (slashable by Symbiotic rules) until the vault epoch ends. Restaker then claims.
    function test_DS11_withdrawAfterBorrow_unslashable() public {
        _borrow(a0, 12_000e6);
        vm.prank(restaker);
        ISymVault(sv.vault).withdraw(restaker, 10e18);
        assertEq(delegation.coverage(a0), 0);
        assertEq(lender.bonus(a0), 0);
        assertEq(delegation.slashableCollateral(a0), 26_000e8); // still slashable during this epoch
        _timeTravel(2 days);
        assertEq(delegation.coverage(a0), 0);
        assertEq(delegation.slashableCollateral(a0), 0); // nothing slashable any more
        uint256 queued = ISymVault(sv.vault).withdrawals(ISymVault(sv.vault).currentEpoch() + 1)
            + ISymVault(sv.vault).withdrawals(ISymVault(sv.vault).currentEpoch());
        console.log("WETH still in Symbiotic withdrawal queue", queued);
        assertEq(queued, 10e18);
        // liquidator would pay the debt and receive 0 collateral
        (,uint256 slashableNow,,,,) = lender.agent(a0);
        assertEq(slashableNow, 0);
        _timeTravel(14 days);
        uint256 ep = ISymVault(sv.vault).epochAt(uint48(block.timestamp - 14 days - 2 days)) + 1;
        vm.prank(restaker);
        ISymVault(sv.vault).claim(restaker, ep);
        assertEq(weth.balanceOf(restaker), 10e18); // restaker got everything back
        assertGt(lender.debt(a0, address(usdc)), 12_000e6); // debt unbacked
    }

    // A-S28: anyone can split restaker interest into many tiny DefaultStakerRewards distributions
    function test_AS28_spamDistributions() public {
        _borrow(a0, 12_000e6);
        for (uint256 i = 0; i < 100; i++) {
            _timeTravel(12);
            lender.realizeRestakerInterest(a0, address(usdc));
        }
        uint256 n = IDSR(rw.stakerRewarder).rewardsLength(address(usdc), adapter.network);
        console.log("distributions", n);
        assertGe(n, 100);
        bytes[] memory hints = new bytes[](0);
        uint256 g = gasleft();
        vm.prank(restaker);
        IDSR(rw.stakerRewarder).claimRewards(restaker, address(usdc), abi.encode(adapter.network, n, hints));
        console.log("claim gas for", n, g - gasleft());
        console.log("restaker usdc", usdc.balanceOf(restaker));
    }

    // A-S30: staker-rewards admin raises adminFee above middleware feeAllowed -> repay reverts
    function test_AS30_adminFeeAboveFeeAllowed_blocksRepay() public {
        _borrow(a0, 12_000e6);
        _timeTravel(1 days);
        vm.prank(env.users.staker_rewards_admin);
        IDSR(rw.stakerRewarder).setAdminFee(1001);
        usdc.mint(a0, 20_000e6);
        vm.startPrank(a0);
        usdc.approve(address(lender), type(uint256).max);
        vm.expectRevert(bytes4(keccak256("HighAdminFee()")));
        lender.repay(address(usdc), type(uint256).max, a0);
        vm.stopPrank();
    }

    // D-S13: stale WETH (collateral) price -> coverage reverts -> USDC repay reverts
    function test_DS13_staleCollateralPrice_blocksRepay() public {
        _borrow(a0, 12_000e6);
        _grantAccess(PriceOracle.setStaleness.selector, env.infra.oracle, address(this));
        PriceOracle(env.infra.oracle).setStaleness(address(weth), 1 hours);
        MockChainlinkPriceFeed(env.ethOracleMocks.chainlinkPriceFeeds[0]).setMockPriceStaleness(2 hours);
        _timeTravel(1 days);
        usdc.mint(a0, 20_000e6);
        vm.startPrank(a0);
        usdc.approve(address(lender), type(uint256).max);
        vm.expectRevert(abi.encodeWithSignature("PriceError(address)", address(weth)));
        lender.repay(address(usdc), type(uint256).max, a0);
        vm.stopPrank();
    }

    // D-S16: vault has no active shares at block.timestamp-1 but coverage > 0 now (1-wei deposit in the
    // same block) -> DefaultStakerRewards reverts InvalidRewardTimestamp -> repay reverts
    function test_DS16_noActiveSharesAtNowMinus1_blocksRepay() public {
        _borrow(a0, 12_000e6);
        _timeTravel(1 hours);
        vm.prank(restaker);
        ISymVault(sv.vault).withdraw(restaker, 10e18);
        _timeTravel(1 hours);
        _restake(makeAddr("griefer"), 1e15); // 0.001 WETH, same block as the repay
        assertGt(delegation.coverage(a0), 0);
        usdc.mint(a0, 20_000e6);
        vm.startPrank(a0);
        usdc.approve(address(lender), type(uint256).max);
        vm.expectRevert(bytes4(keccak256("InvalidRewardTimestamp()")));
        lender.repay(address(usdc), type(uint256).max, a0);
        vm.stopPrank();
    }
}

interface MockERC20Like {
    function mint(address to, uint256 amount) external;
}
