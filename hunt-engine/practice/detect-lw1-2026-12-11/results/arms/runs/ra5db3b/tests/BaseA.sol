// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

// named imports: the token's vendored ovl/utils and OpenZeppelin both declare AccessControlEnumerable & co.
import {OverlayTokenNew} from "../../contracts/ovl/OverlayToken.sol";
import {OverlayV1Mothership} from "../../contracts/mothership/OverlayV1Mothership.sol";
import {OverlayV1UniswapV3Market} from "../../contracts/OverlayV1UniswapV3Market.sol";
import {OverlayV1OVLCollateral} from "../../contracts/collateral/OverlayV1OVLCollateral.sol";

interface VmA {
    function warp(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
}

/// Minimal Uniswap V3 pool stand-in: constant macro / micro TWAP ticks and constant liquidity.
contract MockPoolA {
    address public token0;
    address public token1;
    int24 public macroTick;
    int24 public microTick;
    uint32 public microWindow;
    uint128 public liq;

    constructor(address _t0, address _t1, int24 _macro, int24 _micro, uint32 _microWindow, uint128 _liq) {
        token0 = _t0; token1 = _t1; macroTick = _macro; microTick = _micro; microWindow = _microWindow; liq = _liq;
    }

    function setTicks(int24 _macro, int24 _micro) external { macroTick = _macro; microTick = _micro; }

    // cumulative(now - sa): cum(0) = 0; average over [now-micro, now] = microTick; over longer windows = macroTick
    function observe(uint32[] calldata sa) external view returns (int56[] memory t, uint160[] memory l) {
        t = new int56[](sa.length);
        l = new uint160[](sa.length);
        for (uint i = 0; i < sa.length; i++) {
            if (sa[i] == 0) t[i] = 0;
            else if (sa[i] == microWindow) t[i] = -int56(microTick) * int56(int32(microWindow));
            else t[i] = -int56(macroTick) * int56(int32(sa[i]));
            l[i] = uint160(type(uint128).max) * 1000 - uint160((uint256(sa[i]) << 128) / liq);
        }
    }
}

contract BaseA {
    VmA constant vm = VmA(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    OverlayTokenNew ovl;
    OverlayV1Mothership mothership;
    OverlayV1UniswapV3Market market;
    OverlayV1OVLCollateral collateral;
    MockPoolA marketPool;
    MockPoolA ovlPool;

    address weth = address(0xEEEE);
    address quoteTok = address(0xDDDD);
    address feeTo = address(0xFEE);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);

    uint32 constant MACRO = 3600;
    uint32 constant MICRO = 600;

    function deploy(int24 _macroTick, int24 _microTick, uint _fee, uint _mm, uint _maxLev, uint _k) internal {
        vm.warp(1_700_000_000);
        ovl = new OverlayTokenNew();
        // fee 1e18-scaled as used by OverlayV1Market / OVLCollateral; feeBurnRate 50%, marginBurnRate 50%
        mothership = new OverlayV1Mothership(feeTo, _fee, 0.5e18, 0.5e18);
        mothership.setOVL(address(ovl));
        ovl.grantRole(ovl.ADMIN_ROLE(), address(mothership));

        marketPool = new MockPoolA(weth, quoteTok, _macroTick, _microTick, MICRO, 1e24);
        ovlPool = new MockPoolA(weth, address(ovl), 0, 0, MICRO, 1e24);

        market = new OverlayV1UniswapV3Market(
            address(mothership), address(ovlPool), address(marketPool), quoteTok, weth,
            1e18, MACRO, MICRO, 5e18
        );
        mothership.initializeMarket(address(market));
        // k, pbnj, compoundPeriod, lmbda, staticCap, brrrrdExpected, brrrrdWindowMacro, brrrrdWindowMicro
        market.setEverything(_k, 0.00573e18, MICRO, 1e18, 800_000e18, 26_320e18, 2_592_000, 86_400);

        collateral = new OverlayV1OVLCollateral("uri", address(mothership));
        mothership.initializeCollateral(address(collateral));
        market.addCollateral(address(collateral));
        collateral.setMarketInfo(address(market), _mm, 0.5e18, _maxLev);

        address[3] memory users = [alice, bob, carol];
        for (uint i = 0; i < 3; i++) {
            ovl.mint(users[i], 100_000e18);
            vm.prank(users[i]);
            ovl.approve(address(collateral), type(uint256).max);
        }
        vm.warp(block.timestamp + 1);
    }

    function deployDefault() internal {
        deploy(0, 0, 0.0015e18, 0.1e18, 100, 0);
    }

    // ERC1155 receiver so this contract could hold positions
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external virtual returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata) external virtual returns (bytes4) {
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4) external pure returns (bool) { return true; }
}
