// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./MiniTest.sol";
import {OverlayTokenNew} from "../../contracts/ovl/OverlayToken.sol";
import {OverlayV1Mothership} from "../../contracts/mothership/OverlayV1Mothership.sol";
import {OverlayV1UniswapV3Market} from "../../contracts/OverlayV1UniswapV3Market.sol";
import {OverlayV1OVLCollateral} from "../../contracts/collateral/OverlayV1OVLCollateral.sol";
import {OverlayV1PricePoint} from "../../contracts/market/OverlayV1PricePoint.sol";

/// Minimal Uniswap V3 pool oracle: piecewise-constant tick history, constant liquidity.
contract TriagePool {
    address public token0;
    address public token1;
    uint128 public liq;
    uint256[] public segT;   // segment start times
    int256[] public segTick; // tick from segT[i]
    int256 public bump;      // extra cumulative added only for secondsAgo == 0

    constructor(address _t0, address _t1, int24 _tick, uint128 _liq) {
        token0 = _t0; token1 = _t1; liq = _liq;
        segT.push(0); segTick.push(_tick);
    }

    function setTick(int24 _tick) external { segT.push(block.timestamp); segTick.push(_tick); }
    function setBump(int256 _b) external { bump = _b; }
    function resetTick(int24 _tick) external { delete segT; delete segTick; segT.push(0); segTick.push(_tick); }

    function cum(uint256 t) public view returns (int256 c) {
        for (uint i = 0; i < segT.length; i++) {
            uint s = segT[i];
            if (t <= s) break;
            uint e = i + 1 < segT.length ? segT[i + 1] : type(uint256).max;
            uint end = t < e ? t : e;
            c += segTick[i] * int256(end - s);
        }
    }

    function observe(uint32[] calldata secondsAgos) external view returns (int56[] memory ticks, uint160[] memory liqs) {
        ticks = new int56[](secondsAgos.length);
        liqs = new uint160[](secondsAgos.length);
        for (uint i = 0; i < secondsAgos.length; i++) {
            uint t = block.timestamp - secondsAgos[i];
            int256 c = cum(t);
            if (secondsAgos[i] == 0) c += bump;
            ticks[i] = int56(c);
            liqs[i] = uint160((uint256(t) << 128) / liq);
        }
    }
}

contract TriageBase is MiniTest {
    address constant WETH = 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2;
    address constant DAI = 0x6B175474E89094C44Da98b954EedeAC495271d0F;

    uint constant FEE = 0.0015e18;
    uint constant FEE_BURN = 0.5e18;
    uint constant MARGIN_BURN = 0.5e18;
    uint constant K = 343454218783234;
    uint constant SPREAD = 0.00573e18;
    uint constant COMPOUND = 600;
    uint constant LAMBDA = 0.6e18;
    uint constant STATIC_CAP = 370400e18;
    uint constant BRRRR_EXPECTED = 26320e18;
    uint constant BRRRR_MACRO = 2592000;
    uint constant BRRRR_MICRO = 86400;
    uint constant MM = 0.06e18;
    uint constant REWARD = 0.5e18;
    uint constant MAX_LEV = 100;

    OverlayTokenNew ovl;
    OverlayV1Mothership ms;
    OverlayV1UniswapV3Market market;
    OverlayV1OVLCollateral coll;
    TriagePool marketPool;
    TriagePool ovlPool;

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address feeTo = makeAddr("feeTo");

    uint T0 = 1_700_000_000;

    function setUp() public virtual {
        vm.warp(T0);
        ovl = new OverlayTokenNew();
        ovl.mint(alice, 1_000_000e18);
        ovl.mint(bob, 1_000_000e18);
        ovl.mint(carol, 1_000_000e18);

        marketPool = new TriagePool(DAI, WETH, 0, 1e30);
        ovlPool = new TriagePool(address(ovl), WETH, 0, 1e30);

        ms = new OverlayV1Mothership(feeTo, FEE, FEE_BURN, MARGIN_BURN);
        ovl.grantRole(ovl.ADMIN_ROLE(), address(ms));
        ms.setOVL(address(ovl));

        market = new OverlayV1UniswapV3Market(
            address(ms), address(ovlPool), address(marketPool), WETH, WETH, 1e18, 3600, 600, 5e18);
        market.setEverything(K, SPREAD, COMPOUND, LAMBDA, STATIC_CAP, BRRRR_EXPECTED, BRRRR_MACRO, BRRRR_MICRO);
        ms.initializeMarket(address(market));

        coll = new OverlayV1OVLCollateral("uri", address(ms));
        coll.setMarketInfo(address(market), MM, REWARD, MAX_LEV);
        ms.initializeCollateral(address(coll));
        market.addCollateral(address(coll));

        vm.prank(alice); ovl.approve(address(coll), type(uint256).max);
        vm.prank(bob); ovl.approve(address(coll), type(uint256).max);
        vm.prank(carol); ovl.approve(address(coll), type(uint256).max);
    }

    function next(uint dt) internal { vm.warp(block.timestamp + dt); vm.roll(block.number + 1); }

    function build(address who, uint c, uint lev, bool isLong) internal returns (uint id) {
        vm.prank(who);
        id = coll.build(address(market), c, lev, isLong, 0);
    }

    function posCost(uint id) internal view returns (uint cost) {
        (,,,,,, cost) = coll.positions(id);
    }
}
