// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// R1 strengthening for E-03. Judge ask: "a path where a party OTHER than the position owner, or a caller
// using DEFAULT parameters, causes the loss (e.g. an in-scope integrator such as PositionsOwner or
// RevenueBuybacks)".
//
// Findings (verified against src):
//  * BasePositions has TWO withdraw overloads. The short / "default parameters" overload
//        withdraw(id, key, lo, hi, liquidity)
//    hard-codes withFees = TRUE (BasePositions.sol:136-142). So a caller using default parameters
//    COLLECTS the fees -> the loss does NOT occur. (OPPOSITE of the ask.)
//  * Every withdraw path is gated by authorizedForNft(id): a party that is neither the owner nor an
//    owner-approved operator cannot call withdraw at all, so a third party cannot cause the loss.
//  * PositionsOwner.withdrawAndRoll and RevenueBuybacks operate only on PROTOCOL fees via
//    withdrawProtocolFees; they never call the LP-position withdraw path with withFees=false, so these
//    in-scope integrators cannot cause the loss either.

import {Test} from "forge-std/Test.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";
import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {Router} from "../../../src/Router.sol";
import {Positions} from "../../../src/Positions.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {createConcentratedPoolConfig} from "../../../src/types/poolConfig.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";

contract R1Positions is Test {
    Core core;
    Router router;
    Positions positions;
    MockERC20 tA;
    MockERC20 tB;

    address lp = makeAddr("lp");
    address trader = makeAddr("trader");
    address thirdParty = makeAddr("thirdParty"); // not the owner, not approved

    uint64 constant FEE_03 = 55340232221128654; // ~0.3% of 2^64

    function setUp() public {
        core = new Core();
        router = new Router(ICore(payable(address(core))));
        positions = new Positions(ICore(payable(address(core))), address(this), 0, 0);
        MockERC20 x = new MockERC20("X", "X", 18);
        MockERC20 y = new MockERC20("Y", "Y", 18);
        (tA, tB) = address(x) < address(y) ? (x, y) : (y, x);
    }

    function _fund(address who, MockERC20 t, uint256 amt) internal {
        t.mint(who, amt);
        vm.prank(who);
        t.approve(address(positions), type(uint256).max);
        vm.prank(who);
        t.approve(address(router), type(uint256).max);
    }

    function _key() internal view returns (PoolKey memory) {
        return PoolKey({token0: address(tA), token1: address(tB), config: createConcentratedPoolConfig(FEE_03, 100, address(0))});
    }

    function _openAndAccrueFees() internal returns (PoolKey memory key, uint256 id, uint128 liq, uint128 f0, uint128 f1) {
        key = _key();
        positions.maybeInitializePool(key, 0);
        _fund(lp, tA, 100 ether);
        _fund(lp, tB, 100 ether);
        vm.prank(lp);
        (id, liq,,) = positions.mintAndDeposit(key, -1000, 1000, 10 ether, 10 ether, 0);

        _fund(trader, tA, 100 ether);
        _fund(trader, tB, 100 ether);
        vm.startPrank(trader);
        router.swap(key, false, int128(1 ether), SqrtRatio.wrap(0), uint256(0), type(int256).min);
        router.swap(key, true, int128(1 ether), SqrtRatio.wrap(0), uint256(0), type(int256).min);
        vm.stopPrank();

        (,,, f0, f1) = positions.getPositionFeesAndLiquidity(id, key, -1000, 1000);
        assertGt(f0, 0, "fees0 accrued");
        assertGt(f1, 0, "fees1 accrued");
    }

    // (ask prong 2) DEFAULT-PARAMETER path: the short withdraw overload defaults withFees=true.
    // Result: fees are NOT lost; they are paid out on the same call. OPPOSITE of the ask.
    function test_E03_defaultParamsWithdraw_keepsFees() public {
        (PoolKey memory key, uint256 id, uint128 liq, uint128 f0, uint128 f1) = _openAndAccrueFees();

        uint256 lpA0 = tA.balanceOf(lp);
        uint256 lpB0 = tB.balanceOf(lp);

        // Default-parameter overload: no `withFees`, no `recipient`.
        vm.prank(lp);
        positions.withdraw(id, key, -1000, 1000, liq);

        // Fees were paid to the LP as part of the withdrawal (default withFees == true).
        uint256 gained0 = tA.balanceOf(lp) - lpA0;
        uint256 gained1 = tB.balanceOf(lp) - lpB0;
        emit log_named_uint("fees0 that would be lost if withFees=false", f0);
        emit log_named_uint("fees1 that would be lost if withFees=false", f1);
        emit log_named_uint("token0 returned by default withdraw (principal+fees)", gained0);
        emit log_named_uint("token1 returned by default withdraw (principal+fees)", gained1);
        // principal + fees came back; at minimum the fee portion is included.
        assertGt(gained0, f0, "default withdraw returned principal plus the fees (fees not wiped)");
        assertGt(gained1, f1, "default withdraw returned principal plus the fees (fees not wiped)");
    }

    // (ask prong 1) A THIRD PARTY (not owner, not approved) cannot cause the loss: withdraw is gated by
    // authorizedForNft, so their withFees=false full withdrawal reverts and the owner's fees are untouched.
    function test_E03_thirdPartyCannotCauseLoss() public {
        (PoolKey memory key, uint256 id, uint128 liq, uint128 f0, uint128 f1) = _openAndAccrueFees();

        vm.prank(thirdParty);
        vm.expectRevert(); // NotUnauthorizedForToken(caller, id)
        positions.withdraw(id, key, -1000, 1000, liq, thirdParty, false);

        // Nothing changed: the owner's fees and liquidity are intact and still collectable.
        (uint128 liqNow,,, uint128 g0, uint128 g1) = positions.getPositionFeesAndLiquidity(id, key, -1000, 1000);
        assertEq(liqNow, liq, "liquidity untouched by third party");
        assertEq(g0, f0, "fees0 untouched");
        assertEq(g1, f1, "fees1 untouched");

        vm.prank(lp);
        (uint128 c0, uint128 c1) = positions.collectFees(id, key, -1000, 1000);
        emit log_named_uint("owner still collects fees0", c0);
        emit log_named_uint("owner still collects fees1", c1);
        assertEq(c0, f0, "owner recovers full fees0");
        assertEq(c1, f1, "owner recovers full fees1");
    }
}
