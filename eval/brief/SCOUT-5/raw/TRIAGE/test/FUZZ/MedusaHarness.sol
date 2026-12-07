// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

/// Medusa / Echidna harness: deploys Ramses V3 pool + gauge + fee collector in the constructor through the project's
/// own constructors/initializers (pool created and initialized by the factory, so no etch is needed; the NFP is not
/// used here). Actors are contracts that own direct pool positions and claim from the gauge themselves.
/// Time moves through the fuzzer's own block-timestamp delays (up to 1 week per call), so idle weeks happen.

import {AccessManager} from "@openzeppelin/contracts/access/manager/AccessManager.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {RamsesV3Factory} from "../../../contracts/CL/core/RamsesV3Factory.sol";
import {RamsesV3PoolDeployer} from "../../../contracts/CL/core/RamsesV3PoolDeployer.sol";
import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";
import {GaugeV3} from "../../../contracts/CL/gauge/GaugeV3.sol";
import {ClGaugeFactory} from "../../../contracts/CL/gauge/ClGaugeFactory.sol";
import {FeeCollector} from "../../../contracts/CL/gauge/FeeCollector.sol";
import {ScoutERC20, ScoutVoter, ScoutFeeDistributor} from "./ScoutBase.sol";

interface IHevm {
    function warp(uint256) external;
}

contract MActor {
    RamsesV3Pool public pool;
    GaugeV3 public gauge;
    IERC20 public t0;
    IERC20 public t1;
    IERC20 public em;

    constructor(RamsesV3Pool _pool, GaugeV3 _gauge, IERC20 _em) {
        pool = _pool;
        gauge = _gauge;
        t0 = IERC20(_pool.token0());
        t1 = IERC20(_pool.token1());
        em = _em;
    }

    function mint(int24 lo, int24 hi, uint128 l) external {
        pool.mint(address(this), 0, lo, hi, l, "");
    }

    function burnAll(int24 lo, int24 hi, uint128 l) external {
        pool.burn(0, lo, hi, l);
        pool.collect(address(this), 0, lo, hi, type(uint128).max, type(uint128).max);
    }

    function swap(bool zeroForOne, int256 amt, uint160 lim) external {
        pool.swap(address(this), zeroForOne, amt, lim, "");
    }

    function claim(int24 lo, int24 hi) external returns (uint256 got) {
        address[] memory toks = new address[](1);
        toks[0] = address(em);
        uint256 b = em.balanceOf(address(this));
        gauge.getReward(address(this), 0, lo, hi, toks, address(this));
        got = em.balanceOf(address(this)) - b;
    }

    function uniswapV3MintCallback(uint256 a0, uint256 a1, bytes calldata) external {
        require(msg.sender == address(pool));
        if (a0 > 0) t0.transfer(msg.sender, a0);
        if (a1 > 0) t1.transfer(msg.sender, a1);
    }

    function uniswapV3SwapCallback(int256 d0, int256 d1, bytes calldata) external {
        require(msg.sender == address(pool));
        if (d0 > 0) t0.transfer(msg.sender, uint256(d0));
        if (d1 > 0) t1.transfer(msg.sender, uint256(d1));
    }
}

contract MedusaHarness {
    uint256 constant WEEK = 1 weeks;

    struct Pos {
        uint8 actor;
        int24 lo;
        int24 hi;
    }

    RamsesV3Factory public factory;
    RamsesV3Pool public pool;
    GaugeV3 public gauge;
    ScoutERC20 public token0;
    ScoutERC20 public token1;
    ScoutERC20 public emissions;
    MActor[3] public actors;
    MActor public trader;
    Pos[] public positions;
    mapping(bytes32 => bool) public known;
    uint256 public firstPeriod;
    uint256 public notified;
    uint256 public claimed;

    constructor() {
        // realistic clock (fuzzers may start near timestamp 0; period 0 is not a real deployment state)
        if (block.timestamp < 1_000_000_000) IHevm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D).warp(2800 weeks + 1 days);
        ScoutERC20 a = new ScoutERC20("A", "A");
        ScoutERC20 b = new ScoutERC20("B", "B");
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);
        emissions = new ScoutERC20("E", "E");

        AccessManager am = new AccessManager(address(this));
        factory = new RamsesV3Factory(address(am));
        RamsesV3PoolDeployer dep = new RamsesV3PoolDeployer(address(factory));
        factory.initialize(address(dep));

        ScoutVoter voter = new ScoutVoter(address(emissions));
        ScoutFeeDistributor fd = new ScoutFeeDistributor();
        FeeCollector impl = new FeeCollector();
        FeeCollector fc = FeeCollector(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(FeeCollector.initialize, (address(this), address(voter)))))
        );
        fc.setIsLive(true);
        factory.setFeeCollector(address(fc));
        ClGaugeFactory gf = new ClGaugeFactory(address(0xdead), address(0xbeef), address(voter), address(fc));

        pool = RamsesV3Pool(factory.createPool(address(token0), address(token1), 10, uint160(1 << 96)));
        pool.setFeeProtocol();
        gauge = GaugeV3(voter.createCLGauge(gf, address(pool), address(fd)));

        for (uint256 i; i < 3; ++i) {
            actors[i] = new MActor(pool, gauge, IERC20(address(emissions)));
            token0.mint(address(actors[i]), 1e30);
            token1.mint(address(actors[i]), 1e30);
        }
        trader = new MActor(pool, gauge, IERC20(address(emissions)));
        token0.mint(address(trader), 1e30);
        token1.mint(address(trader), 1e30);
        emissions.mint(address(this), 1e32);
        emissions.approve(address(gauge), type(uint256).max);
        firstPeriod = block.timestamp / WEEK;

        // a full-range LP (actor 0) so there is always in-range liquidity
        actors[0].mint(-887270, 887270, 1e18);
        _track(0, -887270, 887270);
    }

    function _range(uint256 s) internal pure returns (int24, int24) {
        uint256 r = s % 6;
        if (r == 0) return (-600, 600);
        if (r == 1) return (-200, 200);
        if (r == 2) return (0, 400);
        if (r == 3) return (-400, 0);
        if (r == 4) return (100, 300);
        return (-1000, -100);
    }

    function _track(uint8 a, int24 lo, int24 hi) internal {
        bytes32 k = keccak256(abi.encode(a, lo, hi));
        if (!known[k]) {
            known[k] = true;
            positions.push(Pos(a, lo, hi));
        }
    }

    function _liq(Pos memory p) internal view returns (uint128 l) {
        (l,,,,) = pool.positions(keccak256(abi.encodePacked(address(actors[p.actor]), uint256(0), p.lo, p.hi)));
    }

    // ------------------------------------------------------------------ actions
    function mint(uint8 a, uint256 r, uint128 l) public {
        a = uint8(a % 3);
        (int24 lo, int24 hi) = _range(r);
        l = uint128(1e15 + (l % 1e22));
        actors[a].mint(lo, hi, l);
        _track(a, lo, hi);
    }

    function burnAll(uint256 i) public {
        if (positions.length == 0) return;
        Pos memory p = positions[i % positions.length];
        if (p.lo == -887270) return; // keep the full-range LP
        uint128 l = _liq(p);
        if (l == 0) return;
        actors[p.actor].burnAll(p.lo, p.hi, l);
    }

    function swap(bool zeroForOne, uint256 amt) public {
        int256 x = int256(1e14 + (amt % 5e20));
        (uint160 sp,,,,,,) = pool.slot0();
        uint160 lim = TickMath.getSqrtRatioAtTick(zeroForOne ? int24(-3000) : int24(3000));
        if (zeroForOne ? sp <= lim : sp >= lim) return;
        trader.swap(zeroForOne, x, lim);
    }

    function notify(uint256 amt) public {
        uint256 x = 1e18 + (amt % 1e22);
        gauge.notifyRewardAmount(address(emissions), x);
        notified += x;
    }

    function claim(uint256 i) public {
        if (positions.length == 0) return;
        Pos memory p = positions[i % positions.length];
        claimed += actors[p.actor].claim(p.lo, p.hi);
    }

    // ------------------------------------------------------------------ properties
    /// H-BURN: seconds in range must be computable for every position and every period up to lastPeriod
    function property_secondsNeverRevert() public view returns (bool) {
        uint256 last = pool.lastPeriod();
        for (uint256 p = firstPeriod; p <= last; ++p) {
            for (uint256 i; i < positions.length; ++i) {
                Pos memory q = positions[i];
                try pool.positionPeriodSecondsInRange(p, address(actors[q.actor]), 0, q.lo, q.hi) returns (uint256) {}
                catch {
                    return false;
                }
            }
        }
        return true;
    }

    /// P8: finished periods never hand out more than one week of seconds
    function property_secondsBounded() public view returns (bool) {
        uint256 last = pool.lastPeriod();
        for (uint256 p = firstPeriod; p < last; ++p) {
            uint256 sum;
            for (uint256 i; i < positions.length; ++i) {
                Pos memory q = positions[i];
                try pool.positionPeriodSecondsInRange(p, address(actors[q.actor]), 0, q.lo, q.hi) returns (uint256 s) {
                    sum += s;
                } catch {}
            }
            if (sum > (WEEK << 96) + (positions.length + 2) * (1 << 96)) return false;
        }
        return true;
    }

    /// P8: claims never exceed what was notified
    function property_claimsLeNotified() public view returns (bool) {
        return claimed <= notified;
    }

    /// P1: pool keeps owed + protocol fees
    function property_solvent() public view returns (bool) {
        uint256 o0;
        uint256 o1;
        for (uint256 i; i < positions.length; ++i) {
            Pos memory q = positions[i];
            (,,, uint128 a, uint128 b) =
                pool.positions(keccak256(abi.encodePacked(address(actors[q.actor]), uint256(0), q.lo, q.hi)));
            o0 += a;
            o1 += b;
        }
        (uint128 pf0, uint128 pf1) = pool.protocolFees();
        return token0.balanceOf(address(pool)) >= o0 + pf0 && token1.balanceOf(address(pool)) >= o1 + pf1;
    }
}
