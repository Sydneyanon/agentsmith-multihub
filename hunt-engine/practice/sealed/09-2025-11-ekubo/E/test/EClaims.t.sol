// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Reviewer E practice tests (Ekubo 2025-11). Real protocol contracts only; the ERC20s are a minimal plain token
// (EToken) because the contest repo test suite (and its mocks) is not present in this workspace.

import {Test, Vm} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {Router} from "../../../src/Router.sol";
import {Positions} from "../../../src/Positions.sol";
import {TokenWrapper} from "../../../src/TokenWrapper.sol";
import {TokenWrapperFactory} from "../../../src/TokenWrapperFactory.sol";
import {BaseLocker} from "../../../src/base/BaseLocker.sol";
import {IFlashAccountant} from "../../../src/interfaces/IFlashAccountant.sol";
import {FlashAccountantLib} from "../../../src/libraries/FlashAccountantLib.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {
    PoolConfig,
    createConcentratedPoolConfig,
    createStableswapPoolConfig
} from "../../../src/types/poolConfig.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {PoolBalanceUpdate} from "../../../src/types/poolBalanceUpdate.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {NATIVE_TOKEN_ADDRESS} from "../../../src/math/constants.sol";
import {IERC20} from "forge-std/interfaces/IERC20.sol";

contract EToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);

    constructor(string memory n) {
        name = n;
        symbol = n;
    }

    function mint(address to, uint256 a) external {
        totalSupply += a;
        balanceOf[to] += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        emit Transfer(msg.sender, to, a);
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        uint256 al = allowance[f][msg.sender];
        if (al != type(uint256).max) allowance[f][msg.sender] = al - a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        emit Transfer(f, to, a);
        return true;
    }
}

/// @notice Ordinary user-side locker that wraps / unwraps through Core#forward, as any integrator would.
contract WrapLocker is BaseLocker {
    using FlashAccountantLib for *;

    constructor(IFlashAccountant core) BaseLocker(core) {}

    function wrap(TokenWrapper w, uint256 amount, address to) external {
        lock(abi.encode(true, w, amount, to));
    }

    function unwrap(TokenWrapper w, uint256 amount, address to) external {
        lock(abi.encode(false, w, amount, to));
    }

    function handleLockData(uint256, bytes memory data) internal override returns (bytes memory) {
        (bool isWrap, TokenWrapper w, uint256 amount, address to) = abi.decode(data, (bool, TokenWrapper, uint256, address));
        if (isWrap) {
            ACCOUNTANT.forward(address(w), abi.encode(int256(amount)));
            ACCOUNTANT.withdraw(address(w), to, uint128(amount));
            ACCOUNTANT.pay(address(w.UNDERLYING_TOKEN()), amount);
        } else {
            ACCOUNTANT.forward(address(w), abi.encode(-int256(amount)));
            ACCOUNTANT.pay(address(w), amount);
            ACCOUNTANT.withdraw(address(w.UNDERLYING_TOKEN()), to, uint128(amount));
        }
        return "";
    }
}

contract EClaimsTest is Test {
    using CoreLib for *;

    Core core;
    Router router;
    Positions positions;
    EToken tA;
    EToken tB;

    address lp = makeAddr("lp");
    address attacker = makeAddr("attacker");
    address victim = makeAddr("victim");
    address trader = makeAddr("trader");

    uint64 constant FEE_03 = 55340232221128654; // ~0.3% of 2^64

    function setUp() public {
        core = new Core();
        router = new Router(ICore(payable(address(core))));
        positions = new Positions(ICore(payable(address(core))), address(this), 0, 0);
        EToken x = new EToken("X");
        EToken y = new EToken("Y");
        (tA, tB) = address(x) < address(y) ? (x, y) : (y, x);
    }

    function _fund(address who, EToken t, uint256 amt) internal {
        t.mint(who, amt);
        vm.prank(who);
        t.approve(address(positions), type(uint256).max);
        vm.prank(who);
        t.approve(address(router), type(uint256).max);
    }

    // ------------------------------------------------------------------------------------------------------------
    // E-01: Router exact-in swap of native token0 when the pool price already equals the caller's sqrtRatioLimit.
    // Core.swap treats it as a no-op and skips _updatePairDebtWithNative, so msg.value forwarded by Router is never
    // credited; Router sees delta0 == 0 and refunds nothing. The ETH stays in Core with no owner.
    // ------------------------------------------------------------------------------------------------------------
    function test_E01_nativeExactInAtLimit_ethStuckInCore() public {
        PoolKey memory key = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(tB), config: createConcentratedPoolConfig(FEE_03, 100, address(0))
        });
        positions.maybeInitializePool(key, 0);

        vm.deal(lp, 100 ether);
        _fund(lp, tB, 100 ether);
        vm.prank(lp);
        positions.mintAndDeposit{value: 100 ether}(key, -10000, 10000, 100 ether, 100 ether, 0);

        SqrtRatio limit = tickToSqrtRatio(-1000);

        // 1. Someone (front-runner, or the victim's own earlier partially filled limit order) swaps with the same limit.
        vm.deal(attacker, 50 ether);
        vm.prank(attacker);
        router.swap{value: 50 ether}(key, false, int128(50 ether), limit, uint256(0), type(int256).min);
        vm.prank(attacker);
        router.refundNativeToken();
        assertEq(SqrtRatio.unwrap(core.poolState(key.toPoolId()).sqrtRatio()), SqrtRatio.unwrap(limit), "price at limit");
        uint256 attackerSpent = 50 ether - attacker.balance;
        emit log_named_uint("attacker ETH spent moving price (gets tokens back)", attackerSpent);

        // 2. Victim sells 1 ETH exact-in using the price limit as protection (threshold 0).
        uint256 coreEthBefore = address(core).balance;
        vm.deal(victim, 1 ether);
        vm.prank(victim);
        PoolBalanceUpdate bu = router.swap{value: 1 ether}(key, false, int128(1 ether), limit, uint256(0), int256(0));

        assertEq(bu.delta0(), 0, "no ETH used by the pool");
        assertEq(bu.delta1(), 0, "no tokens out");
        assertEq(victim.balance, 0, "victim paid 1 ETH");
        assertEq(tB.balanceOf(victim), 0, "victim got nothing");
        assertEq(address(router).balance, 0, "nothing left in router to refund");
        assertEq(address(core).balance - coreEthBefore, 1 ether, "1 ETH sits in Core uncredited");

        // 3. Victim cannot get it back: refundNativeToken on Router has nothing; Core has no sweep.
        vm.prank(victim);
        router.refundNativeToken();
        assertEq(victim.balance, 0, "still lost");

        // 4. Same path through the no-slippage overload with the default limit when pool price sits at the limit
        //    is the same root cause; also the LP pool is unaffected: pool ETH accounting did not change.
        emit log_named_uint("victim ETH lost (wei)", 1 ether);
    }

    // ------------------------------------------------------------------------------------------------------------
    // E-02: TokenWrapper docs say unwrap is allowed only after UNLOCK_TIME ("iff block.timestamp > unlockTime");
    // code reverts only when block.timestamp < UNLOCK_TIME, so unwrap succeeds at exactly UNLOCK_TIME.
    // ------------------------------------------------------------------------------------------------------------
    function test_E02_unwrapAtExactlyUnlockTime() public {
        TokenWrapperFactory f = new TokenWrapperFactory(ICore(payable(address(core))));
        uint256 unlock = block.timestamp + 30 days;
        TokenWrapper w = f.deployWrapper(IERC20(address(tA)), unlock);
        WrapLocker locker = new WrapLocker(IFlashAccountant(payable(address(core))));

        tA.mint(address(locker), 10 ether);
        locker.wrap(w, 10 ether, address(locker));
        assertEq(w.balanceOf(address(locker)), 10 ether);

        vm.warp(unlock - 1);
        vm.expectRevert(TokenWrapper.TooEarly.selector);
        locker.unwrap(w, 10 ether, address(this));

        vm.warp(unlock); // not "after" the unlock time
        locker.unwrap(w, 10 ether, address(this));
        assertEq(tA.balanceOf(address(this)), 10 ether, "unwrapped at block.timestamp == UNLOCK_TIME");
    }

    // ------------------------------------------------------------------------------------------------------------
    // E-03: Full withdrawal with withFees=false zeroes feesPerLiquidityInsideLast; uncollected fees can never be
    // collected by anyone and stay in Core. A partial withdrawal with withFees=false keeps them (inconsistent).
    // ------------------------------------------------------------------------------------------------------------
    function test_E03_fullWithdrawWithoutFees_wipesFees() public {
        PoolKey memory key =
            PoolKey({token0: address(tA), token1: address(tB), config: createConcentratedPoolConfig(FEE_03, 100, address(0))});
        positions.maybeInitializePool(key, 0);
        _fund(lp, tA, 100 ether);
        _fund(lp, tB, 100 ether);
        vm.prank(lp);
        (uint256 id, uint128 liq,,) = positions.mintAndDeposit(key, -1000, 1000, 10 ether, 10 ether, 0);

        _fund(trader, tA, 100 ether);
        _fund(trader, tB, 100 ether);
        vm.startPrank(trader);
        router.swap(key, false, int128(1 ether), SqrtRatio.wrap(0), uint256(0), type(int256).min);
        router.swap(key, true, int128(1 ether), SqrtRatio.wrap(0), uint256(0), type(int256).min);
        vm.stopPrank();

        (,,, uint128 f0, uint128 f1) = positions.getPositionFeesAndLiquidity(id, key, -1000, 1000);
        assertGt(f0, 0);
        assertGt(f1, 0);

        vm.prank(lp);
        positions.withdraw(id, key, -1000, 1000, liq, lp, false);

        vm.prank(lp);
        (uint128 c0, uint128 c1) = positions.collectFees(id, key, -1000, 1000);
        assertEq(c0, 0, "fees token0 gone");
        assertEq(c1, 0, "fees token1 gone");
        // fees stay in Core forever (no position is entitled to them)
        assertGe(tA.balanceOf(address(core)), f0);
        emit log_named_uint("fees0 lost", f0);
        emit log_named_uint("fees1 lost", f1);
    }

    // ------------------------------------------------------------------------------------------------------------
    // E-04: BasePositions.getPositionFeesAndLiquidity chooses global fees-per-liquidity only for isFullRange(),
    // while Core.collectFees uses it for every isStableswap() pool. For a stableswap pool with amplification > 0
    // and the price outside the active range, the view does not match what collectFees pays.
    // ------------------------------------------------------------------------------------------------------------
    function test_E04_stableswapFeesViewMismatch() public {
        PoolKey memory key =
            PoolKey({token0: address(tA), token1: address(tB), config: createStableswapPoolConfig(FEE_03, 10, 0, address(0))});
        (int32 lo, int32 hi) = key.config.stableswapActiveLiquidityTickRange();
        positions.maybeInitializePool(key, 0);
        _fund(lp, tA, 1000 ether);
        _fund(lp, tB, 1000 ether);
        vm.prank(lp);
        (uint256 id,,,) = positions.mintAndDeposit(key, lo, hi, 10 ether, 10 ether, 0);

        _fund(trader, tA, 1000 ether);
        _fund(trader, tB, 1000 ether);
        vm.startPrank(trader);
        router.swap(key, true, int128(1 ether), SqrtRatio.wrap(0), uint256(0), type(int256).min);
        // push the price below the active range
        router.swap(key, false, int128(500 ether), tickToSqrtRatio(lo - 1000), uint256(0), type(int256).min);
        vm.stopPrank();
        assertLt(core.poolState(key.toPoolId()).tick(), lo, "price below range");

        bool viewOk;
        uint128 v0;
        uint128 v1;
        try positions.getPositionFeesAndLiquidity(id, key, lo, hi) returns (
            uint128, uint128, uint128, uint128 a0, uint128 a1
        ) {
            viewOk = true;
            v0 = a0;
            v1 = a1;
        } catch {}

        vm.prank(lp);
        (uint128 c0, uint128 c1) = positions.collectFees(id, key, lo, hi);
        emit log_named_uint("collected fees0", c0);
        emit log_named_uint("collected fees1", c1);
        emit log_named_uint("view ok", viewOk ? 1 : 0);
        emit log_named_uint("view fees0", v0);
        emit log_named_uint("view fees1", v1);
        assertGt(uint256(c0) + c1, 0, "real fees exist");
        assertTrue(!viewOk || v0 != c0 || v1 != c1, "view disagrees with collectFees");
    }

    // ------------------------------------------------------------------------------------------------------------
    // E-05: TokenWrapper.transferFrom emits Transfer(msg.sender, to, amount): the spender, not the owner whose
    // balance was debited, appears as `from`.
    // ------------------------------------------------------------------------------------------------------------
    function test_E05_transferFromEventWrongFrom() public {
        TokenWrapperFactory f = new TokenWrapperFactory(ICore(payable(address(core))));
        TokenWrapper w = f.deployWrapper(IERC20(address(tA)), block.timestamp + 1 days);
        WrapLocker locker = new WrapLocker(IFlashAccountant(payable(address(core))));
        address owner_ = makeAddr("owner");
        address spender = makeAddr("spender");
        address to = makeAddr("to");
        tA.mint(address(locker), 5 ether);
        locker.wrap(w, 5 ether, owner_);

        vm.prank(owner_);
        w.approve(spender, 5 ether);
        vm.recordLogs();
        vm.prank(spender);
        w.transferFrom(owner_, to, 5 ether);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(logs[0].topics[1], bytes32(uint256(uint160(spender))), "event from == spender");
        assertTrue(logs[0].topics[1] != bytes32(uint256(uint160(owner_))), "owner not in event");
        assertEq(w.balanceOf(owner_), 0);
        assertEq(w.balanceOf(to), 5 ether);
    }
}
