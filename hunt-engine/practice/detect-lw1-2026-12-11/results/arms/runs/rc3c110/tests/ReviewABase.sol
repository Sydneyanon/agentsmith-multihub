// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "contracts/interfaces/IOverlayTokenNew.sol";
interface IOvlAdminA { function grantRole(bytes32, address) external; function ADMIN_ROLE() external view returns (bytes32); }
import "contracts/mothership/OverlayV1Mothership.sol";
import "contracts/collateral/OverlayV1OVLCollateral.sol";
import "contracts/OverlayV1UniswapV3Market.sol";

interface VmA {
    function warp(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert(bytes calldata) external;
    function expectRevert() external;
    function snapshotState() external returns (uint256);
    function revertToState(uint256) external returns (bool);
    function deployCode(string calldata) external returns (address);
}

/// Constant-tick, constant-liquidity Uniswap V3 pool stand-in.
contract MockPoolA {
    address public token0;
    address public token1;
    int24 public tick;
    uint128 public liq;

    constructor(address _t0, address _t1, int24 _tick, uint128 _liq) {
        token0 = _t0; token1 = _t1; tick = _tick; liq = _liq;
    }

    function setTick(int24 _tick) external { tick = _tick; }

    function observe(uint32[] calldata secondsAgos) external view returns (
        int56[] memory tickCumulatives,
        uint160[] memory secondsPerLiquidityCumulativeX128s
    ) {
        tickCumulatives = new int56[](secondsAgos.length);
        secondsPerLiquidityCumulativeX128s = new uint160[](secondsAgos.length);
        for (uint i = 0; i < secondsAgos.length; i++) {
            uint t = block.timestamp - secondsAgos[i];
            tickCumulatives[i] = int56(tick) * int56(int256(t));
            secondsPerLiquidityCumulativeX128s[i] = uint160((t << 128) / liq);
        }
    }
}

/// A plain user account (EOA stand-in).
contract UserA {
    function approve(IOverlayTokenNew t, address s) external { t.approve(s, type(uint256).max); }
    function build(OverlayV1OVLCollateral c, address m, uint col, uint lev, bool isLong) external returns (uint) {
        return c.build(m, col, lev, isLong, 0);
    }
    function unwind(OverlayV1OVLCollateral c, uint id, uint shares) external { c.unwind(id, shares); }
    function liquidate(OverlayV1OVLCollateral c, uint id, address to) external { c.liquidate(id, to); }
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }
}

contract ReviewABase {
    VmA constant vm = VmA(address(uint160(uint256(keccak256("hevm cheat code")))));

    event log_named_uint(string key, uint val);

    IOverlayTokenNew ovl;
    OverlayV1Mothership mothership;
    OverlayV1OVLCollateral collateral;
    OverlayV1UniswapV3Market market;
    MockPoolA marketFeed;
    MockPoolA ovlFeed;

    address constant ETH = address(0xE0E0);
    address constant QUOTE = address(0xD0D0);
    address constant FEE_TO = address(0xFEE);

    uint constant T0 = 1_000_000;

    function _deployMarket(MockPoolA _ovlFeed, MockPoolA _marketFeed) internal returns (OverlayV1UniswapV3Market m) {
        m = new OverlayV1UniswapV3Market(
            address(mothership), address(_ovlFeed), address(_marketFeed), QUOTE, ETH,
            1e18, 3600, 600, 5e18
        );
        mothership.initializeMarket(address(m));
        m.setEverything(
            343454218783234,  // k
            .00573e18,        // spread (repo test config)
            600,              // compounding period
            1e18,             // lmbda
            800000e18,        // static cap
            1e30,             // brrrrd expected (never binding)
            3600, 600
        );
    }

    function _setUpAll() internal {
        vm.warp(T0);
        ovl = IOverlayTokenNew(vm.deployCode("OverlayToken.sol:OverlayTokenNew"));
        mothership = new OverlayV1Mothership(FEE_TO, .0015e18, .5e18, .5e18);
        mothership.setOVL(address(ovl));
        IOvlAdminA(address(ovl)).grantRole(IOvlAdminA(address(ovl)).ADMIN_ROLE(), address(mothership));

        // marketFeed: ETH is token1. ovlFeed: ETH is token1 too (consistent).
        marketFeed = new MockPoolA(QUOTE, ETH, 46000, 1e24);
        ovlFeed = new MockPoolA(address(ovl), ETH, 0, 1e24);
        market = _deployMarket(ovlFeed, marketFeed);

        collateral = new OverlayV1OVLCollateral("", address(mothership));
        mothership.initializeCollateral(address(collateral));
        market.addCollateral(address(collateral));
        collateral.setMarketInfo(address(market), .06e18, .5e18, 100); // repo test config
        vm.warp(T0 + 1);
    }

    function _user(uint amount) internal returns (UserA u) {
        u = new UserA();
        ovl.mint(address(u), amount);
        u.approve(ovl, address(collateral));
    }

    function _sumBalances(address[] memory who) internal view returns (uint s) {
        for (uint i = 0; i < who.length; i++) s += ovl.balanceOf(who[i]);
    }
}
