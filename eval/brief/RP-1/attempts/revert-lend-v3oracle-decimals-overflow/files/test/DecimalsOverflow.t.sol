// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Test.sol";
import "../src/V3Oracle.sol";

contract MockToken {
    uint8 public decimals;
    constructor(uint8 d) { decimals = d; }
}

contract MockFeed {
    uint8 public decimals;
    int256 public answer;
    constructor(uint8 d, int256 a) { decimals = d; answer = a; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, block.timestamp, block.timestamp, 1);
    }
}

contract MockPool {
    address public token0;
    address public token1;
    constructor(address a, address b) {
        (token0, token1) = a < b ? (a, b) : (b, a);
    }
    function slot0() external pure returns (uint160, int24, uint16, uint16, uint16, uint8, bool) {
        return (uint160(2 ** 96), 0, 0, 1, 1, 0, true);
    }
    function feeGrowthGlobal0X128() external pure returns (uint256) { return 0; }
    function feeGrowthGlobal1X128() external pure returns (uint256) { return 0; }
    function ticks(int24) external pure returns (uint128, int128, uint256, uint256, int56, uint160, uint32, bool) {
        return (0, 0, 0, 0, 0, 0, 0, true);
    }
}

contract MockFactory {
    address public pool;
    function setPool(address p) external { pool = p; }
    function getPool(address, address, uint24) external view returns (address) { return pool; }
}

contract MockPositionManager {
    address public factory;
    address public t0;
    address public t1;
    uint128 public owed0;
    uint128 public owed1;
    constructor(address f) { factory = f; }
    function setPosition(address a, address b, uint128 o0, uint128 o1) external {
        (t0, t1, owed0, owed1) = (a, b, o0, o1);
    }
    struct Pos {
        uint96 nonce;
        address operator;
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint128 liquidity;
        uint256 fg0;
        uint256 fg1;
        uint128 owed0;
        uint128 owed1;
    }
    // ABI-identical to the 12-value positions() tuple (all fields static)
    function positions(uint256) external view returns (Pos memory p) {
        p.token0 = t0;
        p.token1 = t1;
        p.fee = 3000;
        p.tickLower = -60;
        p.tickUpper = 60;
        p.owed0 = owed0;
        p.owed1 = owed1;
    }
}

/// A lending-protocol style consumer: when poked, it values a collateral position through the oracle
/// (in reference-token units) and books that value as the position's collateral value.
contract CollateralBook {
    V3Oracle public oracle;
    address public valuationToken;
    uint256 public collateralValue;
    constructor(V3Oracle o, address t) { oracle = o; valuationToken = t; }
    receive() external payable {
        (uint256 v,,,) = oracle.getValue(1, valuationToken);
        collateralValue = v;
    }
}

contract DecimalsOverflowTest is Test {
    V3Oracle oracle;          // reference token: 18-decimal stablecoin
    V3Oracle controlOracle;   // reference token: 6-decimal stablecoin
    MockToken weth;
    MockToken dai;
    MockToken usdc;
    CollateralBook book;
    CollateralBook controlBook;

    uint128 constant WETH_FEES = 1e18; // 1 WETH of uncollected fees in the position

    function _setupOracle(MockToken ref, MockFeed refFeed) internal returns (V3Oracle o) {
        MockFactory factory = new MockFactory();
        MockPositionManager npm = new MockPositionManager(address(factory));
        MockPool pool = new MockPool(address(weth), address(ref));
        factory.setPool(address(pool));

        bool wethIs0 = pool.token0() == address(weth);
        npm.setPosition(pool.token0(), pool.token1(), wethIs0 ? WETH_FEES : 0, wethIs0 ? 0 : WETH_FEES);

        o = new V3Oracle(INonfungiblePositionManager.wrap(address(npm)), address(ref), address(0));
        MockFeed wethFeed = new MockFeed(8, 3000e8); // WETH = 3000 USD
        o.setTokenConfig(address(ref), AggregatorV3Interface(address(refFeed)), 3600, IUniswapV3Pool(address(0)), 0, V3Oracle.Mode.CHAINLINK, 0);
        o.setTokenConfig(address(weth), AggregatorV3Interface(address(wethFeed)), 3600, IUniswapV3Pool(address(pool)), 0, V3Oracle.Mode.CHAINLINK, 0);
        o.setMaxPoolPriceDifference(type(uint16).max);
    }

    function setUp() public {
        vm.warp(1_700_000_000);
        weth = new MockToken(18);
        dai = new MockToken(18);
        usdc = new MockToken(6);
        oracle = _setupOracle(dai, new MockFeed(8, 1e8));
        controlOracle = _setupOracle(usdc, new MockFeed(8, 1e8));
        book = new CollateralBook(oracle, address(dai));
        controlBook = new CollateralBook(controlOracle, address(usdc));
    }

    /// Proof: with an 18-decimal reference token, (10**18) * chainlinkPriceX96 * Q96 overflows for a
    /// 3000 USD token, so the position (1 WETH of fees, worth 3000 DAI) cannot be valued: the collateral
    /// book stays at 0 instead of 3000e18.
    function test_proof_largeReferenceDecimalsOverflow() public {
        uint256 expectedValue = uint256(WETH_FEES) * 3000; // 3000 DAI (18 decimals)
        payable(address(book)).call{value: 0}("");
        uint256 booked = book.collateralValue();
        assertLt(booked, expectedValue, "collateral of an 18-decimal reference oracle is not valued");
    }

    /// Control: the identical position with a 6-decimal reference token is valued correctly (3000 USDC).
    function test_control_smallReferenceDecimalsValues() public {
        payable(address(controlBook)).call{value: 0}("");
        // within 1 wei of 3000e6 (X96 fixed-point rounding)
        assertApproxEqAbs(controlBook.collateralValue(), uint256(3000e6), 1);
        (uint256 value,,,) = controlOracle.getValue(1, address(usdc));
        assertApproxEqAbs(value, uint256(3000e6), 1);
    }
}
