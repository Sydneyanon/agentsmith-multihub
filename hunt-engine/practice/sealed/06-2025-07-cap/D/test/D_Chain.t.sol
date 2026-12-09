// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

import { TestDeployer } from "../../deploy/TestDeployer.sol";
import { MockNetworkMiddleware } from "../../mocks/MockNetworkMiddleware.sol";
import { MockERC4626 } from "../../mocks/MockERC4626.sol";
import { MockERC20 } from "../../mocks/MockERC20.sol";
import { MockAccessControl } from "../../mocks/MockAccessControl.sol";
import { MockChainlinkPriceFeed } from "../../mocks/MockChainlinkPriceFeed.sol";
import { Lender } from "../../../contracts/lendingPool/Lender.sol";
import { Oracle } from "../../../contracts/oracle/Oracle.sol";
import { PriceOracle } from "../../../contracts/oracle/PriceOracle.sol";
import { Vault } from "../../../contracts/vault/Vault.sol";
import { FractionalReserve } from "../../../contracts/vault/FractionalReserve.sol";
import { StakedCap } from "../../../contracts/token/StakedCap.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { stdError } from "forge-std/StdError.sol";
import { console } from "forge-std/console.sol";

interface IDebtIdx {
    function index() external view returns (uint256);
}

contract D_ChainTest is TestDeployer {
    address agent;
    address admin = makeAddr("D_admin");
    address holder = makeAddr("D_holder");
    address liq;
    MockNetworkMiddleware mw;

    function useMockBackingNetwork() internal pure override returns (bool) {
        return true;
    }

    function setUp() public {
        _deployCapTestEnvironment();
        agent = env.testUsers.agents[0];
        liq = env.testUsers.liquidator;
        mw = MockNetworkMiddleware(env.symbiotic.networkAdapter.networkMiddleware);
        _initTestUserMintCapToken(usdVault, holder, 10_000e18); // 10k of each asset
        _grantAccess(Vault.pauseAsset.selector, address(cUSD), admin);
        _grantAccess(Vault.unpauseAsset.selector, address(cUSD), admin);
        _grantAccess(FractionalReserve.setFractionalReserveVault.selector, address(cUSD), admin);
        _grantAccess(FractionalReserve.investAll.selector, address(cUSD), admin);
        _grantAccess(FractionalReserve.setReserve.selector, address(cUSD), admin);
        _grantAccess(PriceOracle.setStaleness.selector, env.infra.oracle, admin);
    }

    // ------------------------------------------------------------------------------------------
    // D-S01: pausing ONE ASSET in the cap vault (Vault.pauseAsset, meant to stop mint/borrow of that
    // asset) makes Lender.repay and Lender.liquidate revert for that asset as soon as any restaker
    // interest has accrued, because realizeRestakerInterest always calls Vault.borrow (whenNotPaused(asset)).
    // Debt keeps growing, the agent goes unhealthy and cannot be liquidated in that asset.
    // ------------------------------------------------------------------------------------------
    function test_D01_vaultAssetPause_blocksRepayAndLiquidation() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);

        // untrusted account cannot pause the asset
        vm.prank(makeAddr("rando"));
        vm.expectRevert();
        cUSD.pauseAsset(address(usdc));

        vm.prank(admin);
        cUSD.pauseAsset(address(usdc)); // e.g. USDC incident: stop new mints/borrows

        vm.warp(block.timestamp + 1 days);
        uint256 debtBefore = lender.debt(agent, address(usdc));
        assertGt(debtBefore, 5000e6, "interest keeps accruing while paused");

        // 1) the agent cannot repay (even fully)
        usdc.mint(agent, 6000e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 6000e6);
        vm.expectRevert(abi.encodeWithSignature("AssetPaused(address)", address(usdc)));
        lender.repay(address(usdc), 100e6, agent);
        vm.expectRevert(abi.encodeWithSignature("AssetPaused(address)", address(usdc)));
        lender.repay(address(usdc), type(uint256).max, agent);
        vm.stopPrank();

        // 2) the agent becomes unhealthy and cannot be liquidated in that asset
        mw.setMockCoverage(agent, 6000e8);
        mw.setMockSlashableCollateral(agent, 6000e8);
        (,,,,, uint256 health) = lender.agent(agent);
        assertLt(health, 1e27);
        lender.openLiquidation(agent);
        vm.warp(block.timestamp + lender.grace() + 1);
        usdc.mint(liq, 5000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), 5000e6);
        vm.expectRevert(abi.encodeWithSignature("AssetPaused(address)", address(usdc)));
        lender.liquidate(agent, address(usdc), 1000e6);
        vm.stopPrank();

        // even emergency liquidation is blocked
        mw.setMockCoverage(agent, 4000e8);
        mw.setMockSlashableCollateral(agent, 4000e8);
        vm.prank(liq);
        vm.expectRevert(abi.encodeWithSignature("AssetPaused(address)", address(usdc)));
        lender.liquidate(agent, address(usdc), 1000e6);

        // control: after unpause the same liquidation works
        vm.prank(admin);
        cUSD.unpauseAsset(address(usdc));
        vm.prank(liq);
        uint256 v = lender.liquidate(agent, address(usdc), 1000e6);
        assertGt(v, 0);
    }

    // ------------------------------------------------------------------------------------------
    // D-S02: one stale asset feed makes the cap-token price revert, which blocks mint AND burn of
    // every other (healthy) asset. Only the proportional redeem (which includes the bad asset) works.
    // ------------------------------------------------------------------------------------------
    function test_D02_oneStaleFeed_blocksMintBurnOfAllAssets() public {
        vm.startPrank(admin);
        Oracle(env.infra.oracle).setStaleness(address(usdt), 1 hours);
        Oracle(env.infra.oracle).setStaleness(address(usdc), 1 hours);
        Oracle(env.infra.oracle).setStaleness(address(usdx), 1 hours);
        Oracle(env.infra.oracle).setStaleness(address(cUSD), 1 hours);
        vm.stopPrank();

        // control: usdc mint works
        usdc.mint(holder, 200e6);
        vm.startPrank(holder);
        usdc.approve(address(cUSD), 200e6);
        cUSD.mint(address(usdc), 100e6, 0, holder, block.timestamp);
        vm.stopPrank();

        // USDT feed goes stale (2h old), USDC feed is fresh
        MockChainlinkPriceFeed(env.usdOracleMocks.chainlinkPriceFeeds[0]).setMockPriceStaleness(2 hours);
        (uint256 p,) = Oracle(env.infra.oracle).getPrice(address(usdc));
        assertEq(p, 1e8, "usdc price itself is fine");

        vm.startPrank(holder);
        vm.expectRevert(abi.encodeWithSignature("PriceError(address)", address(cUSD)));
        cUSD.mint(address(usdc), 100e6, 0, holder, block.timestamp);
        vm.expectRevert(abi.encodeWithSignature("PriceError(address)", address(cUSD)));
        cUSD.burn(address(usdc), 100e18, 0, holder, block.timestamp);
        // redeem (no oracle) still works
        uint256[] memory mins = new uint256[](3);
        cUSD.redeem(100e18, mins, holder, block.timestamp);
        vm.stopPrank();
    }

    // ------------------------------------------------------------------------------------------
    // D-S03: the agent can liquidate ITSELF and collect the liquidation bonus out of its restakers'
    // collateral (no caller != agent check).
    // ------------------------------------------------------------------------------------------
    function test_D03_agentSelfLiquidation_takesBonus() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        mw.setMockCoverage(agent, 6000e8);
        mw.setMockSlashableCollateral(agent, 6000e8);
        lender.openLiquidation(agent);
        vm.warp(block.timestamp + lender.expiry() - 1);
        uint256 bonus = lender.bonus(agent);
        assertGt(bonus, 0);
        usdc.mint(agent, 1000e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 1000e6);
        uint256 slashBefore = mw.mockSlashableCollateral(agent);
        uint256 v = lender.liquidate(agent, address(usdc), 1000e6);
        vm.stopPrank();
        // agent repaid 1000 USDC of its own debt and is awarded > 1000 USD of restaker collateral
        assertGt(v, 1000e8);
        assertApproxEqAbs(v, 1000e8 + 1000e8 * bonus / 1e27, 1000);
        assertApproxEqAbs(slashBefore - mw.mockSlashableCollateral(agent), v, 1e4);
        console.log("self-liquidation value (8dec USD) for 1000 USDC repaid:", v);
    }

    // ------------------------------------------------------------------------------------------
    // D-S04: FractionalReserve partial divest (NOT the redeem-all branch of A-C08): divestAmount adds
    // the reserve top-up, so it can exceed `loaned`; with enough strategy yield the vault withdraws it
    // and `loaned -= divestAmount` underflows.
    // ------------------------------------------------------------------------------------------
    function test_D04_partialDivest_reserveTopUp_underflow() public {
        MockERC4626 yv = new MockERC4626(address(usdc), 0, "yv", "yv");
        vm.startPrank(admin);
        cUSD.setFractionalReserveVault(address(usdc), address(yv));
        cUSD.setReserve(address(usdc), 1_000e6);
        cUSD.investAll(address(usdc));
        vm.stopPrank();
        assertEq(cUSD.loaned(address(usdc)), 9_000e6);
        usdc.mint(address(yv), 2_000e6); // strategy now holds 11_000: enough to serve the whole request
        vm.startPrank(holder);
        vm.expectRevert(stdError.arithmeticError);
        cUSD.burn(address(usdc), 9_500e18, 0, holder, block.timestamp);
        vm.stopPrank();
        // borrow path hits the same revert
        vm.prank(agent);
        vm.expectRevert(stdError.arithmeticError);
        lender.borrow(address(usdc), 9_500e6, agent);
    }

    // ------------------------------------------------------------------------------------------
    // D-S05: StakedCap first depositor: deposit 1 wei, donate + notify, wait for vesting; the next
    // depositor's shares are rounded down hard (OZ virtual offset is 0).
    // ------------------------------------------------------------------------------------------
    function test_D05_stakedCap_firstDepositorInflation() public {
        MockAccessControl ac = new MockAccessControl();
        MockERC20 cap = new MockERC20("cUSD", "cUSD", 18);
        StakedCap impl = new StakedCap();
        StakedCap s = StakedCap(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(StakedCap.initialize, (address(ac), address(cap), 1 days))))
        );
        address att = makeAddr("att");
        address vic = makeAddr("vic");
        cap.mint(att, 1000e18 + 1);
        cap.mint(vic, 1500e18);
        vm.startPrank(att);
        cap.approve(address(s), type(uint256).max);
        s.deposit(1, att);
        cap.transfer(address(s), 1000e18);
        s.notify();
        vm.stopPrank();
        vm.warp(block.timestamp + 1 days);
        vm.startPrank(vic);
        cap.approve(address(s), type(uint256).max);
        uint256 sh = s.deposit(1500e18, vic);
        vm.stopPrank();
        uint256 vicValue = s.previewRedeem(sh);
        uint256 attValue = s.previewRedeem(s.balanceOf(att));
        console.log("victim shares", sh, "victim value", vicValue);
        console.log("attacker value", attValue);
        assertEq(sh, 2);
        assertLt(vicValue, 1500e18 - 200e18, "victim lost >200 of 1500 to rounding");
        assertLt(attValue, 1000e18, "attacker also loses (not profitable)");
    }

    // D-S05b: same root cause, no attacker needed: rewards notified while stcUSD has no (or dust) supply.
    function test_D05b_stakedCap_rewardsWithZeroSupply_depositorsLose() public {
        MockAccessControl ac = new MockAccessControl();
        MockERC20 cap = new MockERC20("cUSD", "cUSD", 18);
        StakedCap impl = new StakedCap();
        StakedCap s = StakedCap(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(StakedCap.initialize, (address(ac), address(cap), 1 days))))
        );
        cap.mint(address(s), 100e18); // fee auction proceeds arrive before anyone has staked
        s.notify();
        vm.warp(block.timestamp + 1 days);
        address u1 = makeAddr("u1");
        address u2 = makeAddr("u2");
        cap.mint(u1, 1000e18);
        cap.mint(u2, 200e18);
        vm.startPrank(u1);
        cap.approve(address(s), type(uint256).max);
        uint256 sh1 = s.deposit(1000e18, u1);
        vm.stopPrank();
        vm.startPrank(u2);
        cap.approve(address(s), type(uint256).max);
        uint256 sh2 = s.deposit(200e18, u2);
        vm.stopPrank();
        console.log("u1 shares", sh1, "value", s.previewRedeem(sh1));
        console.log("u2 shares", sh2, "value", s.previewRedeem(sh2));
        assertEq(sh1, 9);
        assertEq(sh2, 1);
        assertLt(s.previewRedeem(sh2), 200e18 * 70 / 100, "second depositor instantly down >30%");
    }

    // ------------------------------------------------------------------------------------------
    // D-C02 (chain F-11/F-45 + F-28/F-49): an agent whose delegation is gone (coverage 0, nothing slashable)
    // is unrecoverable bad debt, yet its debt token keeps accruing and ANYONE can keep calling
    // Lender.realizeInterest, which borrows real assets out of the cap vault and sends them to the fee
    // auction (stcUSD). cUSD backing is paid out as "yield" on a loan that will never be repaid.
    // ------------------------------------------------------------------------------------------
    function test_D06_chain_badDebtInterestDrainsVault() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 9000e6, agent);
        // restakers leave / are fully slashed elsewhere: nothing covers the debt any more
        mw.setMockCoverage(agent, 0);
        mw.setMockSlashableCollateral(agent, 0);
        // a liquidator would have to repay for nothing
        usdc.mint(liq, 1000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), 1000e6);
        uint256 v = lender.liquidate(agent, address(usdc), 1000e6);
        vm.stopPrank();
        assertEq(v, 0, "liquidator receives nothing: nobody will liquidate");

        uint256 availBefore = cUSD.availableBalance(address(usdc));
        uint256 auctionBefore = usdc.balanceOf(address(cUSDFeeAuction));
        uint256 borrowsBefore = cUSD.totalBorrows(address(usdc));
        uint256 drained;
        address rando = makeAddr("rando");
        for (uint256 i; i < 12; i++) {
            vm.warp(block.timestamp + 30 days);
            if (cUSD.availableBalance(address(usdc)) == 0) break;
            vm.prank(rando);
            drained += lender.realizeInterest(address(usdc));
        }
        uint256 availAfter = cUSD.availableBalance(address(usdc));
        console.log("usdc drained from vault to fee auction over 1y on dead debt:", drained);
        assertEq(drained, availBefore, "every remaining USDC in the vault was paid out as interest on dead debt");
        assertEq(availAfter, 0);
        vm.startPrank(holder);
        vm.expectRevert();
        cUSD.burn(address(usdc), 10e18, 0, holder, block.timestamp);
        vm.stopPrank();
        assertEq(usdc.balanceOf(address(cUSDFeeAuction)) - auctionBefore, drained);
        assertEq(availBefore - availAfter, drained);
        assertEq(cUSD.totalBorrows(address(usdc)) - borrowsBefore, drained);
        // cUSD supply and totalSupplies are unchanged: holders are told they are fully backed
        // while the withdrawable USDC shrank by `drained`.
    }

    // ------------------------------------------------------------------------------------------
    // D-S07: ScaledToken reverts InvalidMintAmount when amount.rayDiv(index) rounds to 0. Once the debt
    // index is > 2e27, a 1-wei restaker-interest accrual makes realizeRestakerInterest (and therefore
    // repay / liquidate / borrow) revert for that block.
    // ------------------------------------------------------------------------------------------
    function test_D07_oneWeiRestakerInterest_revertsAtHighIndex() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 100e6, agent);
        address dt = usdVault.debtTokens[1];
        for (uint256 i; i < 40 && IDebtIdx(dt).index() <= 2e27; i++) {
            vm.warp(block.timestamp + 90 days);
            lender.realizeRestakerInterest(agent, address(usdc));
        }
        console.log("debt index", IDebtIdx(dt).index());
        assertGt(IDebtIdx(dt).index(), 2e27);
        bool found;
        for (uint256 t = 1; t < 60; t++) {
            vm.warp(block.timestamp + 1);
            uint256 accrued = lender.debt(agent, address(usdc)) - IERC20(dt).balanceOf(agent);
            if (accrued == 1) {
                found = true;
                break;
            }
            if (accrued > 1) break;
        }
        assertTrue(found, "found a block with exactly 1 wei accrued");
        vm.expectRevert(abi.encodeWithSignature("InvalidMintAmount()"));
        lender.realizeRestakerInterest(agent, address(usdc));
        usdc.mint(agent, 1000e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 1000e6);
        vm.expectRevert(abi.encodeWithSignature("InvalidMintAmount()"));
        lender.repay(address(usdc), 10e6, agent);
        vm.stopPrank();
    }

    event DistributeReward(address agent, address asset, uint256 amount);

    // ------------------------------------------------------------------------------------------
    // D-C03 (chain F-06/F-24 + dead debt + permissionless realizeRestakerInterest): for an agent with
    // zero coverage, anyone can keep realizing restaker interest: the cap vault lends real USDC to the
    // Delegation contract where it is stranded, and anyone can then route it to ANOTHER agent's
    // restakers via Delegation.distributeRewards(otherAgent, asset). Vault funds flow to third parties.
    // ------------------------------------------------------------------------------------------
    function test_D08_chain_deadAgentRestakerInterest_routedToOtherAgentsStakers() public {
        address agent2 = env.testUsers.agents[1];
        vm.prank(agent);
        lender.borrow(address(usdc), 9000e6, agent);
        mw.setMockCoverage(agent, 0);
        mw.setMockSlashableCollateral(agent, 0);

        uint256 availBefore = cUSD.availableBalance(address(usdc));
        address rando = makeAddr("rando");
        uint256 total;
        for (uint256 i; i < 4; i++) {
            vm.warp(block.timestamp + 90 days);
            vm.prank(rando);
            total += lender.realizeRestakerInterest(agent, address(usdc));
        }
        assertGt(total, 400e6, "~5%/y of the dead debt leaves the vault");
        assertEq(availBefore - cUSD.availableBalance(address(usdc)), total);
        assertEq(usdc.balanceOf(address(delegation)), total, "stranded in Delegation (agent has no coverage)");

        uint256 mwBefore = usdc.balanceOf(address(mw));
        vm.expectEmit(false, false, false, true, address(delegation));
        emit DistributeReward(agent2, address(usdc), total);
        vm.prank(rando);
        delegation.distributeRewards(agent2, address(usdc)); // paid out as agent2's staker rewards
        assertEq(usdc.balanceOf(address(delegation)), 0);
        assertEq(usdc.balanceOf(address(mw)) - mwBefore, total);
        console.log("vault USDC routed to another agent's restakers:", total);
    }

    // D-S09: at exactly liquidationStart + expiry neither liquidate nor openLiquidation is possible.
    function test_D09_expiryBoundary_neitherLiquidateNorReopen() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        mw.setMockCoverage(agent, 6000e8);
        mw.setMockSlashableCollateral(agent, 6000e8);
        lender.openLiquidation(agent);
        vm.warp(lender.liquidationStart(agent) + lender.expiry());
        usdc.mint(liq, 1000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), 1000e6);
        vm.expectRevert(abi.encodeWithSignature("LiquidationExpired()"));
        lender.liquidate(agent, address(usdc), 1000e6);
        vm.expectRevert(abi.encodeWithSignature("LiquidationAlreadyOpened()"));
        lender.openLiquidation(agent);
        vm.stopPrank();
        // one second later a new window (with a fresh grace period) has to be opened
        vm.warp(block.timestamp + 1);
        lender.openLiquidation(agent);
        vm.prank(liq);
        vm.expectRevert(abi.encodeWithSignature("GracePeriodNotOver()"));
        lender.liquidate(agent, address(usdc), 1000e6);
    }

    // D-S10: liquidate() on an agent without debt panics (division by zero) instead of a clean error.
    function test_D10_liquidateZeroDebt_divByZero() public {
        vm.prank(liq);
        vm.expectRevert(stdError.divisionError);
        lender.liquidate(agent, address(usdc), 1);
    }
}
