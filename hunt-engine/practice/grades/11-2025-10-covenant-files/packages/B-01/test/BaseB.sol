// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";
import {IPyth} from "@pyth/IPyth.sol";
import {PythStructs} from "@pyth/PythStructs.sol";
import {AggregatorV3Interface} from "@euler-price-oracle/adapter/chainlink/AggregatorV3Interface.sol";

import {Covenant} from "src/Covenant.sol";
import {MarketId, MarketParams, MarketState, MintParams, RedeemParams, SwapParams, AssetType, SynthTokens, TokenPrices} from "src/interfaces/ICovenant.sol";
import {CovenantCurator} from "src/curators/CovenantCurator.sol";
import {ChainlinkOracle} from "src/curators/oracles/chainlink/ChainlinkOracle.sol";
import {PythOracle} from "src/curators/oracles/pyth/PythOracle.sol";
import {CrossAdapter} from "src/curators/oracles/CrossAdapter.sol";
import {LatentSwapLEX} from "src/lex/latentswap/LatentSwapLEX.sol";
import {LexConfig, LexState} from "src/lex/latentswap/interfaces/ILatentSwapLEX.sol";
import {FixedPoint} from "src/lex/latentswap/libraries/FixedPoint.sol";
import {LatentSwapLib} from "src/periphery/libraries/LatentSwapLib.sol";

/// Plain 18/6-decimal ERC20 used as base / quote asset (stand-in for WETH / USDC).
contract TokB is ERC20 {
    uint8 internal _d;
    constructor(string memory n, string memory s, uint8 d) ERC20(n, s) { _d = d; }
    function decimals() public view override returns (uint8) { return _d; }
    function mint(address to, uint256 a) external { _mint(to, a); }
}

/// Mock of the EXTERNAL Chainlink aggregator (dependency, not protocol code).
contract AggB is AggregatorV3Interface {
    uint8 public override decimals = 8;
    int256 public answer;
    uint256 public updatedAt;
    function set(int256 a, uint256 t) external { answer = a; updatedAt = t; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

/// Mock of the EXTERNAL Pyth contract (dependency, not protocol code).
/// Behaves like real Pyth for what matters here: anyone may push a signed update
/// (here: abi-encoded Price) for a fee; an update is stored only if it is newer
/// than the stored one; getPriceUnsafe returns the stored price.
contract PythB is IPyth {
    PythStructs.Price internal _p;
    uint256 public feePerUpdate = 1 wei;
    function getValidTimePeriod() external pure returns (uint) { return 60; }
    function getPriceUnsafe(bytes32) external view returns (PythStructs.Price memory) { return _p; }
    function getPrice(bytes32) external view returns (PythStructs.Price memory) { return _p; }
    function getPriceNoOlderThan(bytes32, uint256) external view returns (PythStructs.Price memory) { return _p; }
    function getEmaPriceUnsafe(bytes32) external view returns (PythStructs.Price memory) { return _p; }
    function getEmaPrice(bytes32) external view returns (PythStructs.Price memory) { return _p; }
    function getEmaPriceNoOlderThan(bytes32, uint256) external view returns (PythStructs.Price memory) { return _p; }
    function updatePriceFeeds(bytes[] calldata data) external payable {
        require(msg.value == feePerUpdate * data.length, "fee");
        for (uint256 i; i < data.length; i++) {
            PythStructs.Price memory q = abi.decode(data[i], (PythStructs.Price));
            if (q.publishTime > _p.publishTime) _p = q;
        }
    }
    function updatePriceFeedsIfNecessary(bytes[] calldata, bytes32[] calldata, uint64[] calldata) external payable {}
    function getUpdateFee(bytes[] calldata data) external view returns (uint256) { return feePerUpdate * data.length; }
    function parsePriceFeedUpdates(bytes[] calldata, bytes32[] calldata, uint64, uint64)
        external payable returns (PythStructs.PriceFeed[] memory) { return new PythStructs.PriceFeed[](0); }
}

abstract contract BaseB is Test {
    // LEX parameters copied from the contest's own PoC template (test/poc/C4PoC.t.sol)
    uint160 internal constant P_MAX = uint160((1095445 * FixedPoint.Q96) / 1000000);
    uint160 internal constant P_MIN = uint160(FixedPoint.Q192 / P_MAX);
    uint32 internal constant DURATION = 30 days;
    int64 internal constant LN_RATE_BIAS = 5012540000000000;
    bytes32 internal constant FEED = bytes32(uint256(196));

    address internal gov = address(this);
    address internal alice = makeAddr("alice"); // honest user
    address internal bob = makeAddr("bob"); // honest user
    address internal eve = makeAddr("eve"); // attacker (ordinary user)

    Covenant internal cov;
    LatentSwapLEX internal lex;
    CovenantCurator internal curator;
    TokB internal weth;
    TokB internal usd;
    AggB internal agg;
    ChainlinkOracle internal clOracle;
    PythB internal pyth;
    PythOracle internal pythOracle;

    function _deployCore(uint8 swapFee) internal {
        vm.warp(1_700_000_000);
        weth = new TokB("Wrapped Ether", "WETH", 18);
        usd = new TokB("USD Coin", "USDC", 18);
        cov = new Covenant(gov);
        uint160 limH = LatentSwapLib.getSqrtPriceFromLTVX96(P_MIN, P_MAX, 9500);
        uint160 limMax = LatentSwapLib.getSqrtPriceFromLTVX96(P_MIN, P_MAX, 9999);
        lex = new LatentSwapLEX(gov, address(cov), P_MAX, P_MIN, limH, limMax, LN_RATE_BIAS, DURATION, swapFee);
        cov.setEnabledLEX(address(lex), true);
        curator = new CovenantCurator(gov);
        cov.setEnabledCurator(address(curator), true);
        agg = new AggB();
        agg.set(2000e8, block.timestamp);
        clOracle = new ChainlinkOracle(address(weth), address(usd), address(agg), 1 hours);
        pyth = new PythB();
        pythOracle = new PythOracle(address(pyth), address(weth), address(usd), FEED, 15 minutes, 100);
    }

    function _params() internal view returns (MarketParams memory) {
        return MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(curator), lex: address(lex)});
    }

    function _pythData(int64 px, uint256 t) internal pure returns (bytes memory) {
        bytes[] memory arr = new bytes[](1);
        arr[0] = abi.encode(PythStructs.Price({price: px, conf: 0, expo: -8, publishTime: t}));
        return abi.encode(arr);
    }

    function _pushPyth(int64 px, uint256 t) internal {
        bytes[] memory arr = new bytes[](1);
        arr[0] = abi.encode(PythStructs.Price({price: px, conf: 0, expo: -8, publishTime: t}));
        pyth.updatePriceFeeds{value: 1}(arr);
    }

    function _fund(address who, uint256 amt) internal {
        weth.mint(who, amt);
        vm.prank(who);
        weth.approve(address(cov), type(uint256).max);
        vm.deal(who, 1 ether);
    }

    function _mint(address who, MarketId id, MarketParams memory p, uint256 amt) internal returns (uint256 a, uint256 z) {
        vm.prank(who);
        (a, z) = cov.mint(MintParams({marketId: id, marketParams: p, baseAmountIn: amt, to: who,
            minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
    }

    function _redeem(address who, MarketId id, MarketParams memory p, uint256 a, uint256 z) internal returns (uint256 out) {
        vm.prank(who);
        out = cov.redeem(RedeemParams({marketId: id, marketParams: p, aTokenAmountIn: a, zTokenAmountIn: z,
            to: who, minAmountOut: 0, data: "", msgValue: 0}));
    }

    function _swapP(MarketId id, MarketParams memory p, AssetType i, AssetType o, address to, uint256 amt, bytes memory data, uint256 v)
        internal pure returns (SwapParams memory)
    {
        return SwapParams({marketId: id, marketParams: p, assetIn: i, assetOut: o, to: to, amountSpecified: amt,
            amountLimit: 0, isExactIn: true, data: data, msgValue: v});
    }

    function _synths(MarketId id) internal view returns (ERC20 a, ERC20 z) {
        SynthTokens memory s = lex.getSynthTokens(id);
        a = ERC20(s.aToken);
        z = ERC20(s.zToken);
    }
}
