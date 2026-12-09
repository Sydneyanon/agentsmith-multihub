// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

import { TestDeployer } from "../../deploy/TestDeployer.sol";
import { MockNetworkMiddleware } from "../../mocks/MockNetworkMiddleware.sol";
import { StrictMockNetworkMiddleware } from "./StrictMockNetworkMiddleware.sol";
import { Lender } from "../../../contracts/lendingPool/Lender.sol";
import { Oracle } from "../../../contracts/oracle/Oracle.sol";
import { Vault } from "../../../contracts/vault/Vault.sol";
import { ILender } from "../../../contracts/interfaces/ILender.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { MockERC20 } from "../../mocks/MockERC20.sol";
import { console } from "forge-std/console.sol";

contract A_LenderTest is TestDeployer {
    address agent;
    address agent2;
    address cUsdHolder = makeAddr("cUsdHolder");
    MockNetworkMiddleware mw;

    function useMockBackingNetwork() internal pure override returns (bool) {
        return true;
    }

    function setUp() public {
        _deployCapTestEnvironment();
        agent = env.testUsers.agents[0];
        agent2 = env.testUsers.agents[1];
        mw = MockNetworkMiddleware(env.symbiotic.networkAdapter.networkMiddleware);
        // seed vault with 10_000 USDC of liquidity
        vm.startPrank(cUsdHolder);
        _initTestUserMintCapToken(usdVault, address(usdc), cUsdHolder, 10_000e6);
        vm.stopPrank();
    }

    function _useStrictMiddleware() internal {
        vm.etch(address(mw), type(StrictMockNetworkMiddleware).runtimeCode);
    }

    function _repay(address who, uint256 amt) internal returns (uint256) {
        vm.startPrank(who);
        usdc.mint(who, amt);
        usdc.approve(address(lender), amt);
        uint256 r = lender.repay(address(usdc), amt, agent);
        vm.stopPrank();
        return r;
    }

    // ---------------------------------------------------------------------------------------------
    // A-S01: pausing a reserve in the Lender (only meant to stop new borrows) makes repay/liquidate
    // revert because realizeRestakerInterest distributes a ZERO reward to Symbiotic staker rewards.
    // ---------------------------------------------------------------------------------------------
    function test_A01_pausedReserve_repayReverts() public {
        _useStrictMiddleware();
        vm.prank(agent);
        lender.borrow(address(usdc), 1000e6, agent);
        vm.warp(block.timestamp + 1 days);

        // control: with reserve unpaused a partial repay works
        uint256 snap = vm.snapshotState();
        _repay(agent, 100e6);
        vm.revertToState(snap);

        vm.prank(env.users.lender_admin);
        lender.pauseAsset(address(usdc), true);

        usdc.mint(agent, 100e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 100e6);
        vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
        lender.repay(address(usdc), 100e6, agent);
        vm.stopPrank();

        // permissionless realizeRestakerInterest also reverts
        vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
        lender.realizeRestakerInterest(agent, address(usdc));
    }

    // A-S02: same root cause, reached by an untrusted state: vault fully utilised (availableBalance == 0)
    function test_A02_fullUtilisation_repayAndLiquidateRevert() public {
        _useStrictMiddleware();
        vm.prank(agent);
        lender.borrow(address(usdc), type(uint256).max, agent); // takes all available USDC
        assertEq(cUSD.availableBalance(address(usdc)), 0);
        vm.warp(block.timestamp + 1 days);

        usdc.mint(agent, 1000e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 1000e6);
        vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
        lender.repay(address(usdc), 1000e6, agent);
        vm.stopPrank();

        // make the agent unhealthy and try to liquidate: also reverts
        mw.setMockCoverage(agent, 12_000e8);
        mw.setMockSlashableCollateral(agent, 12_000e8);
        (,,,,, uint256 health) = lender.agent(agent);
        assertLt(health, 1e27);
        lender.openLiquidation(agent);
        vm.warp(block.timestamp + 2 hours);
        address liq = env.testUsers.liquidator;
        usdc.mint(liq, 5000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), 5000e6);
        vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
        lender.liquidate(agent, address(usdc), 5000e6);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------------------------------------
    // A-S03: anyone may call realizeRestakerInterest every block; per-call flooring of accrued
    // interest loses restaker yield.
    // ---------------------------------------------------------------------------------------------
    function _restakerInterestWithPoking(uint256 debt, uint256 steps, uint256 stepSec, bool poke)
        internal
        returns (uint256 total)
    {
        uint256 snap = vm.snapshotState();
        vm.prank(agent);
        lender.borrow(address(usdc), debt, agent);
        uint256 balBefore = usdc.balanceOf(address(mw));
        for (uint256 i; i < steps; i++) {
            vm.warp(block.timestamp + stepSec);
            if (poke) lender.realizeRestakerInterest(agent, address(usdc));
        }
        if (!poke) lender.realizeRestakerInterest(agent, address(usdc));
        total = usdc.balanceOf(address(mw)) - balBefore; // Delegation forwards to network (mock keeps it)
        vm.revertToState(snap);
    }

    function test_A03_restakerInterest_pokingLosesYield() public {
        uint256 debt = 100e6; // minBorrow
        uint256 once = _restakerInterestWithPoking(debt, 300, 12, false);
        uint256 poked = _restakerInterestWithPoking(debt, 300, 12, true);
        console.log("restaker interest once / poked every block (100 USDC, 1h):", once, poked);
        assertLt(poked, once);
        // loss > 0.01% of yield
        assertGt((once - poked) * 10000, once);

        uint256 debt2 = 1000e6;
        uint256 once2 = _restakerInterestWithPoking(debt2, 300, 12, false);
        uint256 poked2 = _restakerInterestWithPoking(debt2, 300, 12, true);
        console.log("restaker interest once / poked every block (1000 USDC, 1h):", once2, poked2);
        assertLt(poked2, once2);
    }

    // ---------------------------------------------------------------------------------------------
    // A-S04: realized restaker interest for an agent whose coverage is 0 stays in Delegation and
    // is then swept to ANOTHER agent's restakers by anyone calling distributeRewards(otherAgent)
    // ---------------------------------------------------------------------------------------------
    function test_A04_strandedRewardsGoToOtherAgent() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 1000e6, agent);
        vm.warp(block.timestamp + 30 days);
        // agent's delegation disappears (restakers left / slashed elsewhere)
        mw.setMockCoverage(agent, 0);
        mw.setMockSlashableCollateral(agent, 0);

        uint256 r = lender.realizeRestakerInterest(agent, address(usdc));
        assertGt(r, 0);
        assertEq(usdc.balanceOf(address(delegation)), r, "interest stuck in Delegation");

        // anyone routes it to agent2's restakers
        vm.expectCall(address(mw), abi.encodeCall(MockNetworkMiddleware.distributeRewards, (agent2, address(usdc))));
        vm.prank(makeAddr("anyone"));
        delegation.distributeRewards(agent2, address(usdc));
        assertEq(usdc.balanceOf(address(delegation)), 0);
        assertEq(usdc.balanceOf(address(mw)), r);
    }

    // ---------------------------------------------------------------------------------------------
    // A-S05: liquidation window stays open after health recovers (nobody calls closeLiquidation);
    // a later dip can be liquidated at once with no new grace period and with the bonus already ramped
    // ---------------------------------------------------------------------------------------------
    function test_A05_staleLiquidationWindow_noGrace() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        // dip
        mw.setMockCoverage(agent, 6000e8);
        mw.setMockSlashableCollateral(agent, 6000e8);
        lender.openLiquidation(agent);
        // recover a minute later (nobody closes)
        vm.warp(block.timestamp + 1 minutes);
        mw.setMockCoverage(agent, 1_000_000e8);
        mw.setMockSlashableCollateral(agent, 1_000_000e8);
        (,,,,, uint256 h) = lender.agent(agent);
        assertGt(h, 1e27);
        // 20 hours later a new dip happens
        vm.warp(block.timestamp + 20 hours);
        mw.setMockCoverage(agent, 6000e8);
        mw.setMockSlashableCollateral(agent, 6000e8);
        assertGt(lender.liquidationStart(agent), 0, "window still open");
        uint256 b = lender.bonus(agent);
        console.log("bonus immediately after new dip:", b);
        assertGt(b, 0);
        // liquidate immediately, no grace for this dip
        address liq = env.testUsers.liquidator;
        usdc.mint(liq, 1000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), 1000e6);
        uint256 v = lender.liquidate(agent, address(usdc), 1000e6);
        vm.stopPrank();
        assertGt(v, 0);
    }

    // ---------------------------------------------------------------------------------------------
    // A-S06: if minBorrow is raised above an agent's current debt, partial repay underflows
    // ---------------------------------------------------------------------------------------------
    function test_A06_minBorrowAboveDebt_partialRepayReverts() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 200e6, agent);
        vm.prank(env.users.lender_admin);
        lender.setMinBorrow(address(usdc), 500e6);
        usdc.mint(agent, 50e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 50e6);
        vm.expectRevert(); // arithmetic underflow: agentDebt - minBorrow
        lender.repay(address(usdc), 50e6, agent);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------------------------------------
    // A-S07: maxLiquidatable ignores the liquidation bonus, so liquidating the max amount leaves
    // health below targetHealth (and possibly still < 1)
    // ---------------------------------------------------------------------------------------------
    function test_A07_maxLiquidation_doesNotReachTarget() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        mw.setMockCoverage(agent, 7000e8);
        mw.setMockSlashableCollateral(agent, 7000e8);
        lender.openLiquidation(agent);
        vm.warp(block.timestamp + 1 days - 1); // near expiry -> bonus near cap
        uint256 maxL = lender.maxLiquidatable(agent, address(usdc));
        uint256 b = lender.bonus(agent);
        address liq = env.testUsers.liquidator;
        usdc.mint(liq, maxL);
        vm.startPrank(liq);
        usdc.approve(address(lender), maxL);
        lender.liquidate(agent, address(usdc), maxL);
        vm.stopPrank();
        (,,,,, uint256 h) = lender.agent(agent);
        console.log("bonus, health after max liquidation (target 1.25e27):", b, h);
        assertLt(h, lender.targetHealth());
    }

    // ---------------------------------------------------------------------------------------------
    // A-S08: Lender.realizeInterest is permissionless and borrows the realised interest out of the
    // vault, lowering availableBalance -> cUSD holders cannot burn that USDC even though agents have
    // not paid anything yet.
    // ---------------------------------------------------------------------------------------------
    function test_A08_realizeInterest_reducesBurnable() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 9000e6, agent);
        vm.warp(block.timestamp + 365 days);
        uint256 availBefore = cUSD.availableBalance(address(usdc));
        vm.prank(makeAddr("anyone"));
        uint256 realized = lender.realizeInterest(address(usdc));
        uint256 availAfter = cUSD.availableBalance(address(usdc));
        console.log("available before/after, realized:", availBefore, availAfter, realized);
        assertEq(availBefore - availAfter, realized);
        assertGt(realized, 0);
    }

    // A-S02b: an untrusted caller reaches the A-S02 state on purpose: permissionless realizeInterest
    // borrows the accrued vault interest out of the vault, availableBalance hits 0, and every repay of
    // that asset then reverts (with real Symbiotic staker rewards).
    function test_A02b_realizeInterestThenRepayReverts() public {
        _useStrictMiddleware();
        vm.prank(agent);
        lender.borrow(address(usdc), 9000e6, agent);
        vm.warp(block.timestamp + 365 days);
        vm.prank(makeAddr("griefer"));
        lender.realizeInterest(address(usdc));
        assertEq(cUSD.availableBalance(address(usdc)), 0);
        usdc.mint(agent, 1000e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 1000e6);
        vm.expectRevert(StrictMockNetworkMiddleware.InsufficientReward.selector);
        lender.repay(address(usdc), 1000e6, agent);
        vm.stopPrank();
    }

    // A-S13: ReserveLogic.addAsset caps reserves at 255 although the bitmap/ids support 256
    function test_A13_reserveLimit255() public {
        uint256 count = lender.reservesCount();
        vm.startPrank(env.users.lender_admin);
        for (uint256 i = count; i < 255; i++) {
            MockERC20 a = new MockERC20("A", "A", 6);
            lender.addAsset(
                ILender.AddAssetParams({
                    asset: address(a),
                    vault: address(cUSD),
                    debtToken: address(1),
                    interestReceiver: address(1),
                    bonusCap: 0,
                    minBorrow: 0
                })
            );
        }
        assertEq(lender.reservesCount(), 255);
        MockERC20 last = new MockERC20("L", "L", 6);
        vm.expectRevert();
        lender.addAsset(
            ILender.AddAssetParams({
                asset: address(last),
                vault: address(cUSD),
                debtToken: address(1),
                interestReceiver: address(1),
                bonusCap: 0,
                minBorrow: 0
            })
        );
        vm.stopPrank();
    }

    // A-S22: DebtToken interest rate is only refreshed on mint/burn; an oracle rate change does not
    // apply to accrual until the next borrow/repay/realization touches the token.
    function test_A22_debtTokenRateStaleUntilTouched() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 1000e6, agent);
        address dt = usdVault.debtTokens[1];
        uint256 snap = vm.snapshotState();
        vm.warp(block.timestamp + 30 days);
        uint256 idxNoChange = IDebtTokenIdx(dt).index();
        vm.revertToState(snap);
        vm.prank(env.users.rate_oracle_admin);
        Oracle(env.infra.oracle).setBenchmarkRate(address(usdc), 0.5e27);
        vm.warp(block.timestamp + 30 days);
        uint256 idxAfterChange = IDebtTokenIdx(dt).index();
        assertEq(idxAfterChange, idxNoChange, "new benchmark rate not applied");
    }

    // A-S23: while the cap vault is paused (pauseProtocol), Vault.repay reverts so Lender.repay and
    // liquidate revert, while interest keeps accruing on agents.
    function test_A23_vaultPause_blocksRepayAndLiquidation() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 1000e6, agent);
        address admin = makeAddr("pauser");
        _grantAccess(Vault.pauseProtocol.selector, address(cUSD), admin);
        // untrusted account cannot pause
        vm.prank(makeAddr("rando"));
        vm.expectRevert();
        cUSD.pauseProtocol();
        vm.prank(admin);
        cUSD.pauseProtocol();
        vm.warp(block.timestamp + 1 days);
        usdc.mint(agent, 1000e6);
        vm.startPrank(agent);
        usdc.approve(address(lender), 1000e6);
        vm.expectRevert();
        lender.repay(address(usdc), 500e6, agent);
        vm.stopPrank();
    }

    // A-S27: once coverage <= debt the liquidation bonus is 0 (even in emergency), so a liquidator gets
    // at most 1:1 value -> no incentive to liquidate exactly when bad debt is forming.
    function test_A27_noBonusWhenUnderwater() public {
        vm.prank(agent);
        lender.borrow(address(usdc), 5000e6, agent);
        mw.setMockCoverage(agent, 4900e8);
        mw.setMockSlashableCollateral(agent, 4900e8);
        assertEq(lender.bonus(agent), 0);
        address liq = env.testUsers.liquidator;
        usdc.mint(liq, 1000e6);
        vm.startPrank(liq);
        usdc.approve(address(lender), 1000e6);
        uint256 v = lender.liquidate(agent, address(usdc), 1000e6); // emergency: no window needed
        vm.stopPrank();
        assertEq(v, 1000e8, "liquidator receives exactly the repaid value, no bonus");
    }
}

interface IDebtTokenIdx {
    function index() external view returns (uint256);
}
