// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ScoutBase} from "./ScoutBase.sol";
import {Handler} from "./Handler.sol";
import {console2} from "forge-std/console2.sol";

abstract contract InvariantsBase is ScoutBase {
    Handler internal h;

    function _idle() internal pure virtual returns (bool noIdle);

    function setUp() public virtual override {
        super.setUp();
        address[] memory a = new address[](3);
        a[0] = alice;
        a[1] = bob;
        a[2] = attacker;
        h = new Handler(pool, router, nfp, gauge, a, distributor, carol, address(emissions), _idle());
        targetContract(address(h));
    }

    function _hash(Handler.Pos memory p) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(p.owner, p.index, p.lo, p.hi));
    }

    /// P8: for every finished period, the sum of all positions' seconds-in-range is at most one week.
    function invariant_periodSecondsBounded() public view {
        uint256 n = h.positionsLength();
        uint256 last = pool.lastPeriod();
        for (uint256 p = h.firstPeriod(); p < last; ++p) {
            uint256 sum;
            for (uint256 i; i < n; ++i) {
                Handler.Pos memory q = h.getPos(i);
                try pool.positionPeriodSecondsInRange(p, q.owner, q.index, q.lo, q.hi) returns (uint256 s) {
                    sum += s;
                } catch {}
            }
            if (sum > (WEEK << 96) + n * (1 << 96)) {
                console2.log("period", p, "seconds", sum >> 96);
            }
            assertLe(sum, (WEEK << 96) + n * (1 << 96), "P8 seconds > 1 week");
        }
    }

    /// P8/P10: claims per period never exceed that period's funding.
    function invariant_periodClaimsBounded() public view {
        uint256 n = h.positionsLength();
        uint256 cur = block.timestamp / WEEK;
        for (uint256 p = h.firstPeriod(); p <= cur; ++p) {
            uint256 sum;
            for (uint256 i; i < n; ++i) {
                sum += gauge.periodClaimedAmount(p, _hash(h.getPos(i)), address(emissions));
            }
            assertLe(sum, gauge.tokenTotalSupplyByPeriod(p, address(emissions)) + n, "P8 claims > funding");
        }
    }

    function invariant_gaugeClaimsLeNotified() public view {
        assertLe(h.ghostClaimed(), h.ghostNotified());
    }

    /// P1: pool holds at least all owed tokens + protocol fees.
    function invariant_poolSolvency() public view {
        uint256 n = h.positionsLength();
        uint256 o0;
        uint256 o1;
        for (uint256 i; i < n; ++i) {
            (,,, uint128 t0, uint128 t1) = pool.positions(_hash(h.getPos(i)));
            o0 += t0;
            o1 += t1;
        }
        (uint128 pf0, uint128 pf1) = pool.protocolFees();
        assertGe(token0.balanceOf(address(pool)), o0 + pf0, "P1 token0");
        assertGe(token1.balanceOf(address(pool)), o1 + pf1, "P1 token1");
    }

    /// P3: NFP record mirrors the pool position (only NFP functions are used on NFP positions).
    function invariant_nfpMirror() public view {
        uint256 n = h.nfpIdsLength();
        for (uint256 i; i < n; ++i) {
            uint256 id = h.nfpIds(i);
            (,,, int24 lo, int24 hi, uint128 liq,,,,) = nfp.positions(id);
            (uint128 pl,,,,) = pool.positions(keccak256(abi.encodePacked(address(nfp), id, lo, hi)));
            assertEq(liq, pl, "P3 nfp != pool");
        }
    }

    /// P5: unprivileged actors cannot move the fee or the fee split.
    function invariant_feeConfig() public view {
        (,,,,, uint8 fp,) = pool.slot0();
        assertEq(fp, 80);
        assertEq(pool.fee(), 500);
    }

    function invariant_callSummary() public view {
        console2.log("calls", h.calls());
    }
}

/// no calendar week passes without a pool interaction
/// forge-config: default.invariant.depth = 150
/// forge-config: default.invariant.runs = 48
contract InvariantsNoIdleTest is InvariantsBase {
    function _idle() internal pure override returns (bool) {
        return true;
    }
}

/// no idle weeks + a full-range sentinel LP (governor) that is never burned, so in-range liquidity is always > 0 and
/// the positions' seconds must add up to the whole period (P9: no reward lost, none created).
/// forge-config: default.invariant.depth = 200
/// forge-config: default.invariant.runs = 64
contract InvariantsSentinelTest is InvariantsBase {
    int24 constant SLO = -887270;
    int24 constant SHI = 887270;

    function _idle() internal pure override returns (bool) {
        return true;
    }

    function setUp() public override {
        super.setUp();
        mintDirect(governor, governor, 7, SLO, SHI, 1e18);
    }

    function invariant_periodSecondsExact() public view {
        uint256 n = h.positionsLength();
        uint256 last = pool.lastPeriod();
        for (uint256 p = h.firstPeriod(); p < last; ++p) {
            uint256 sum = pool.positionPeriodSecondsInRange(p, governor, 7, SLO, SHI);
            bool reverted;
            for (uint256 i; i < n; ++i) {
                Handler.Pos memory q = h.getPos(i);
                try pool.positionPeriodSecondsInRange(p, q.owner, q.index, q.lo, q.hi) returns (uint256 s) {
                    sum += s;
                } catch {
                    reverted = true;
                }
            }
            if (reverted) continue; // known H-BURN (BurnedPosition.t.sol); look for other breaks
            uint256 expected = p == h.firstPeriod() ? (WEEK - 1 days) << 96 : WEEK << 96;
            uint256 tol = (2 + n) << 96; // a couple of seconds of rounding
            if (sum + tol < expected || sum > expected + tol) {
                console2.log("period", p);
                console2.log("sum seconds", sum >> 96);
                console2.log("expected seconds", expected >> 96);
            }
            assertApproxEqAbs(sum, expected, tol, "P9 seconds sum != period length");
        }
    }
}

/// idle weeks allowed
/// forge-config: default.invariant.depth = 150
/// forge-config: default.invariant.runs = 48
contract InvariantsIdleTest is InvariantsBase {
    function _idle() internal pure override returns (bool) {
        return false;
    }
}
