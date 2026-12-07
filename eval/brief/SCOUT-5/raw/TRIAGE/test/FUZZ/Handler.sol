// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";
import {TestRamsesV3Callee} from "../../../contracts/CL/core/test/TestRamsesV3Callee.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";
import {NonfungiblePositionManager} from "../../../contracts/CL/periphery/NonfungiblePositionManager.sol";
import {INonfungiblePositionManager} from "../../../contracts/CL/periphery/interfaces/INonfungiblePositionManager.sol";
import {GaugeV3} from "../../../contracts/CL/gauge/GaugeV3.sol";

/// Handler: realistic random actions by several unprivileged actors on one Ramses V3 pool + NFP + gauge.
/// `noIdle` = true makes every warp end with a permissionless pool._advancePeriod() (so no calendar period passes
/// without a pool interaction); false allows idle weeks.
contract Handler is Test {
    struct Pos {
        address owner;
        uint256 index;
        int24 lo;
        int24 hi;
    }

    RamsesV3Pool public pool;
    TestRamsesV3Callee public router;
    NonfungiblePositionManager public nfp;
    GaugeV3 public gauge;
    IERC20 public token0;
    IERC20 public token1;
    IERC20 public emissions;
    address public distributor;
    address public trader;
    address[] public actors;
    bool public noIdle;

    Pos[] public positions; // every direct position ever touched + every NFP position (owner = nfp, index = id)
    mapping(bytes32 => bool) public known;
    uint256[] public nfpIds;
    uint256 public firstPeriod;

    // ghosts
    uint256 public ghostNotified;
    uint256 public ghostClaimed;
    uint256 public calls;

    constructor(
        RamsesV3Pool _pool,
        TestRamsesV3Callee _router,
        NonfungiblePositionManager _nfp,
        GaugeV3 _gauge,
        address[] memory _actors,
        address _distributor,
        address _trader,
        address _emissions,
        bool _noIdle
    ) {
        pool = _pool;
        router = _router;
        nfp = _nfp;
        gauge = _gauge;
        token0 = IERC20(_pool.token0());
        token1 = IERC20(_pool.token1());
        emissions = IERC20(_emissions);
        actors = _actors;
        distributor = _distributor;
        trader = _trader;
        noIdle = _noIdle;
        firstPeriod = block.timestamp / 1 weeks;
    }

    // ------------------------------------------------------------------ views for invariants
    function positionsLength() external view returns (uint256) {
        return positions.length;
    }

    function nfpIdsLength() external view returns (uint256) {
        return nfpIds.length;
    }

    function getPos(uint256 i) external view returns (Pos memory) {
        return positions[i];
    }

    function _range(uint256 seed) internal pure returns (int24 lo, int24 hi) {
        uint256 r = seed % 6;
        if (r == 0) return (-600, 600);
        if (r == 1) return (-200, 200);
        if (r == 2) return (0, 400);
        if (r == 3) return (-400, 0);
        if (r == 4) return (100, 300);
        return (-1000, -100);
    }

    function _track(address owner, uint256 index, int24 lo, int24 hi) internal {
        bytes32 h = keccak256(abi.encodePacked(owner, index, lo, hi));
        if (!known[h]) {
            known[h] = true;
            positions.push(Pos(owner, index, lo, hi));
        }
    }

    // ------------------------------------------------------------------ actions
    function mintDirect(uint256 actorSeed, uint256 rangeSeed, uint256 idxSeed, uint256 liq) external {
        calls++;
        if (positions.length >= 40) return;
        address a = actors[actorSeed % actors.length];
        (int24 lo, int24 hi) = _range(rangeSeed);
        uint256 index = idxSeed % 2;
        uint128 l = uint128(bound(liq, 1e15, 1e22));
        vm.prank(a);
        router.mint(address(pool), a, index, lo, hi, l);
        _track(a, index, lo, hi);
    }

    function burnDirect(uint256 posSeed, uint256 frac) external {
        calls++;
        if (positions.length == 0) return;
        Pos memory p = positions[posSeed % positions.length];
        if (p.owner == address(nfp)) return;
        (uint128 liq,,,,) = pool.positions(keccak256(abi.encodePacked(p.owner, p.index, p.lo, p.hi)));
        if (liq == 0) return;
        uint128 amt = frac % 3 == 0 ? liq : uint128(bound(frac, 1, liq));
        vm.startPrank(p.owner);
        pool.burn(p.index, p.lo, p.hi, amt);
        pool.collect(p.owner, p.index, p.lo, p.hi, type(uint128).max, type(uint128).max);
        vm.stopPrank();
    }

    function pokeDirect(uint256 posSeed) external {
        calls++;
        if (positions.length == 0) return;
        Pos memory p = positions[posSeed % positions.length];
        if (p.owner == address(nfp)) return;
        (uint128 liq,,,,) = pool.positions(keccak256(abi.encodePacked(p.owner, p.index, p.lo, p.hi)));
        if (liq == 0) return;
        vm.prank(p.owner);
        pool.burn(p.index, p.lo, p.hi, 0);
    }

    function mintNfp(uint256 actorSeed, uint256 rangeSeed, uint256 amt) external {
        calls++;
        if (positions.length >= 40) return;
        address a = actors[actorSeed % actors.length];
        (int24 lo, int24 hi) = _range(rangeSeed);
        uint256 x = bound(amt, 1e15, 1e21);
        int24 ts = pool.tickSpacing(); // read before prank (fix: run 3 had every NFP mint revert)
        vm.prank(a);
        (uint256 id,,,) = nfp.mint(
            INonfungiblePositionManager.MintParams({
                token0: address(token0),
                token1: address(token1),
                tickSpacing: ts,
                tickLower: lo,
                tickUpper: hi,
                amount0Desired: x,
                amount1Desired: x,
                amount0Min: 0,
                amount1Min: 0,
                recipient: a,
                deadline: block.timestamp
            })
        );
        nfpIds.push(id);
        _track(address(nfp), id, lo, hi);
    }

    function increaseNfp(uint256 idSeed, uint256 amt) external {
        calls++;
        if (nfpIds.length == 0) return;
        uint256 id = nfpIds[idSeed % nfpIds.length];
        address owner;
        try nfp.ownerOf(id) returns (address o) {
            owner = o;
        } catch {
            return;
        }
        uint256 x = bound(amt, 1e15, 1e21);
        vm.prank(owner);
        nfp.increaseLiquidity(
            INonfungiblePositionManager.IncreaseLiquidityParams(id, x, x, 0, 0, block.timestamp)
        );
    }

    function decreaseNfp(uint256 idSeed, uint256 frac) external {
        calls++;
        if (nfpIds.length == 0) return;
        uint256 id = nfpIds[idSeed % nfpIds.length];
        address owner;
        try nfp.ownerOf(id) returns (address o) {
            owner = o;
        } catch {
            return;
        }
        (,,,,, uint128 liq,,,,) = nfp.positions(id);
        if (liq == 0) return;
        uint128 amt = frac % 3 == 0 ? liq : uint128(bound(frac, 1, liq));
        vm.startPrank(owner);
        nfp.decreaseLiquidity(INonfungiblePositionManager.DecreaseLiquidityParams(id, amt, 0, 0, block.timestamp));
        nfp.collect(INonfungiblePositionManager.CollectParams(id, owner, type(uint128).max, type(uint128).max));
        vm.stopPrank();
    }

    function swap(bool zeroForOne, uint256 amt) external {
        calls++;
        uint256 x = bound(amt, 1e14, 5e20);
        (uint160 sp,,,,,,) = pool.slot0();
        if (zeroForOne) {
            uint160 lim = TickMath.getSqrtRatioAtTick(-3000);
            if (sp <= lim) return;
            vm.prank(trader);
            router.swapExact0For1(address(pool), x, trader, lim);
        } else {
            uint160 lim = TickMath.getSqrtRatioAtTick(3000);
            if (sp >= lim) return;
            vm.prank(trader);
            router.swapExact1For0(address(pool), x, trader, lim);
        }
    }

    function flash(uint256 amt) external {
        calls++;
        uint256 x = bound(amt, 1e12, 1e18);
        if (token0.balanceOf(address(pool)) < x) return;
        uint256 fee = (x * pool.fee() + 1e6 - 1) / 1e6;
        vm.prank(trader);
        router.flash(address(pool), trader, x, 0, x + fee, 0);
    }

    function warp(uint256 secs) external {
        calls++;
        uint256 s = bound(secs, 1 minutes, noIdle ? 3 days : 16 days);
        vm.warp(block.timestamp + s);
        if (noIdle) pool._advancePeriod();
    }

    function notify(uint256 amt) external {
        calls++;
        uint256 x = bound(amt, 1e18, 1e22);
        vm.prank(distributor);
        gauge.notifyRewardAmount(address(emissions), x);
        ghostNotified += x;
    }

    function notifyNext(uint256 amt) external {
        calls++;
        uint256 x = bound(amt, 1e18, 1e22);
        vm.prank(distributor);
        gauge.notifyRewardAmountNextPeriod(address(emissions), x);
        ghostNotified += x;
    }

    function claim(uint256 posSeed) external {
        calls++;
        if (positions.length == 0) return;
        Pos memory p = positions[posSeed % positions.length];
        address[] memory toks = new address[](1);
        toks[0] = address(emissions);
        address receiver;
        uint256 before;
        if (p.owner == address(nfp)) {
            try nfp.ownerOf(p.index) returns (address o) {
                receiver = o;
            } catch {
                return;
            }
            before = emissions.balanceOf(receiver);
            vm.prank(receiver);
            gauge.getReward(p.index, toks);
        } else {
            receiver = p.owner;
            before = emissions.balanceOf(receiver);
            vm.prank(receiver);
            gauge.getReward(p.owner, p.index, p.lo, p.hi, toks, receiver);
        }
        ghostClaimed += emissions.balanceOf(receiver) - before;
    }

    /// permissionless outside caching of a past period for any position (P10)
    function cacheOutside(uint256 posSeed, uint256 periodSeed) external {
        calls++;
        if (positions.length == 0) return;
        Pos memory p = positions[posSeed % positions.length];
        uint256 cur = block.timestamp / 1 weeks;
        if (cur <= firstPeriod) return;
        uint256 period = firstPeriod + (periodSeed % (cur - firstPeriod));
        vm.prank(actors[0]);
        gauge.cachePeriodEarned(period, address(emissions), p.owner, p.index, p.lo, p.hi, true);
    }
}
