// SPDX-License-Identifier: MIT
pragma solidity 0.8.7;

import {OverlayTokenNew} from "../../contracts/ovl/OverlayToken.sol";
import {OverlayV1Mothership} from "../../contracts/mothership/OverlayV1Mothership.sol";
import {OverlayV1UniswapV3MarketZeroLambdaShim} from "../../contracts/shims/OverlayV1UniswapV3MarketZeroLambdaShim.sol";
import {OverlayV1OVLCollateral} from "../../contracts/collateral/OverlayV1OVLCollateral.sol";

interface Vm {
    function warp(uint256) external;
    function roll(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert(bytes calldata) external;
    function expectRevert() external;
}

/// Minimal Uniswap V3 pool oracle: constant tick, constant liquidity.
contract MockPoolC {
    address public token0;
    address public token1;
    int24 public tick;
    uint256 public liq;

    constructor(address _t0, address _t1, int24 _tick, uint256 _liq) {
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

contract ReviewCBase {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address constant WETH = 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2;
    address constant DAI = 0x6B175474E89094C44Da98b954EedeAC495271d0F;

    address internal feeTo = address(0xFEE);
    address internal alice = address(0xA11CE);
    address internal bob = address(0xB0B);
    address internal carol = address(0xCA201);

    OverlayTokenNew internal tok;
    OverlayV1Mothership internal ms;
    OverlayV1UniswapV3MarketZeroLambdaShim internal market;
    OverlayV1OVLCollateral internal coll;
    MockPoolC internal marketFeed;
    MockPoolC internal ovlFeed;

    uint256 internal deployTs;

    function _setUp() internal {
        vm.warp(1_700_000_000);
        tok = new OverlayTokenNew();
        ms = new OverlayV1Mothership(feeTo, 0.0015e18, 0.5e18, 0.5e18);
        tok.grantRole(tok.ADMIN_ROLE(), address(ms));
        ms.setOVL(address(tok));

        marketFeed = new MockPoolC(DAI, WETH, 0, 1e18);
        ovlFeed = new MockPoolC(address(tok), WETH, 0, 1e18);

        market = new OverlayV1UniswapV3MarketZeroLambdaShim(
            address(ms), address(ovlFeed), address(marketFeed), WETH, WETH,
            1e18, 3600, 600, 5e18
        );
        deployTs = block.timestamp;
        market.setEverything(
            343454218783234, // k
            0.00573e18,      // pbnj
            600,             // compounding period
            0,               // lmbda
            800000e18,       // static cap
            26320e18,        // brrrrd expected
            2592000,         // brrrrd window macro (30 days)
            86400            // brrrrd window micro (1 day)
        );
        ms.initializeMarket(address(market));
        coll = new OverlayV1OVLCollateral("uri", address(ms));
        coll.setMarketInfo(address(market), 0.06e18, 0.5e18, 100);
        ms.initializeCollateral(address(coll));
        market.addCollateral(address(coll));

        tok.mint(alice, 1_000_000e18);
        tok.mint(bob, 1_000_000e18);
        tok.mint(carol, 1_000_000e18);
        vm.prank(alice); tok.approve(address(coll), type(uint256).max);
        vm.prank(bob); tok.approve(address(coll), type(uint256).max);
        vm.prank(carol); tok.approve(address(coll), type(uint256).max);
        // leave the market deployment block (see C-S: sentinel position 0)
        _next(60);
    }

    function _next(uint256 dt) internal {
        vm.warp(block.timestamp + dt);
        vm.roll(block.number + 1);
    }

    function assertTrue(bool c, string memory m) internal pure { require(c, m); }

    // ERC1155 receiver so this contract can hold positions if ever needed
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external virtual returns (bytes4) {
        return this.onERC1155Received.selector;
    }
    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155BatchReceived.selector;
    }
}
