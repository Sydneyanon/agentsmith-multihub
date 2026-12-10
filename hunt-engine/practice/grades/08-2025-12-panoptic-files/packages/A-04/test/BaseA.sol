// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {PanopticPool} from "@contracts/PanopticPool.sol";
import {SemiFungiblePositionManager} from "@contracts/SemiFungiblePositionManagerV4.sol";
import {CollateralTracker} from "@contracts/CollateralTracker.sol";
import {RiskEngine} from "@contracts/RiskEngine.sol";
import {PanopticFactory as PanopticFactoryV4} from "@contracts/PanopticFactoryV4.sol";
import {IRiskEngine} from "@contracts/interfaces/IRiskEngine.sol";
import {ISemiFungiblePositionManager} from "@contracts/interfaces/ISemiFungiblePositionManager.sol";
import {TokenId} from "@types/TokenId.sol";
import {LeftRightUnsigned, LeftRightSigned} from "@types/LeftRight.sol";
import {Pointer} from "@types/Pointer.sol";
import {PoolManager} from "v4-core/PoolManager.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {Currency} from "v4-core/types/Currency.sol";
import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {TickMath} from "v4-core/libraries/TickMath.sol";
import {V4RouterSimple} from "./V4RouterSimple.sol";
import {ERC20S} from "./ERC20S.sol";

/// @notice Shared deployment for reviewer A tests: real PoolManager, real SFPM V4, real RiskEngine,
/// real factory-deployed PanopticPool + CollateralTrackers. No mocks of core contracts.
contract BaseA is Test {
    PoolManager manager;
    V4RouterSimple router;
    SemiFungiblePositionManager sfpm;
    RiskEngine re;
    PanopticFactoryV4 factory;
    PanopticPool pp;
    CollateralTracker ct0;
    CollateralTracker ct1;
    ERC20S tokenA;
    ERC20S tokenB;
    address t0;
    address t1;
    PoolKey key;
    uint64 poolId;

    int24 constant TS = 10;

    address lp = makeAddr("lp");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address swapper = makeAddr("swapper");

    function _deploy() internal {
        vm.warp(1_700_000_000);
        manager = new PoolManager(address(this));
        router = new V4RouterSimple(manager);
        tokenA = new ERC20S("A", "A", 18);
        tokenB = new ERC20S("B", "B", 18);
        (t0, t1) = address(tokenA) < address(tokenB)
            ? (address(tokenA), address(tokenB))
            : (address(tokenB), address(tokenA));
        key = PoolKey(Currency.wrap(t0), Currency.wrap(t1), 500, TS, IHooks(address(0)));
        manager.initialize(key, uint160(1 << 96)); // tick 0

        // full range liquidity from a swapper/LP
        _fund(swapper, 1e30);
        vm.startPrank(swapper);
        ERC20S(t0).approve(address(router), type(uint256).max);
        ERC20S(t1).approve(address(router), type(uint256).max);
        router.modifyLiquidity(
            address(0),
            key,
            (TickMath.MIN_TICK / TS) * TS,
            (TickMath.MAX_TICK / TS) * TS,
            1_000_000 ether
        );
        vm.stopPrank();

        sfpm = new SemiFungiblePositionManager(IPoolManager(address(manager)), 10 ** 13, 10 ** 13, 0);
        re = new RiskEngine(10_000_000, 10_000_000, address(0), address(0));
        CollateralTracker ctRef = new CollateralTracker(10);
        PanopticPool ppRef = new PanopticPool(ISemiFungiblePositionManager(address(sfpm)));
        factory = new PanopticFactoryV4(
            sfpm,
            IPoolManager(address(manager)),
            address(ppRef),
            address(ctRef),
            new bytes32[](0),
            new uint256[][](0),
            new Pointer[][](0)
        );
        pp = factory.deployNewPool(key, IRiskEngine(address(re)), 0);
        ct0 = pp.collateralToken0();
        ct1 = pp.collateralToken1();
        poolId = pp.poolId();
    }

    function _fund(address who, uint256 amt) internal {
        ERC20S(t0).mint(who, amt);
        ERC20S(t1).mint(who, amt);
    }

    function _depositBoth(address who, uint256 amt) internal {
        _fund(who, amt);
        vm.startPrank(who);
        ERC20S(t0).approve(address(ct0), type(uint256).max);
        ERC20S(t1).approve(address(ct1), type(uint256).max);
        ct0.deposit(amt, who);
        ct1.deposit(amt, who);
        vm.stopPrank();
    }

    function _deposit0(address who, uint256 amt) internal {
        ERC20S(t0).mint(who, amt);
        vm.startPrank(who);
        ERC20S(t0).approve(address(ct0), type(uint256).max);
        ct0.deposit(amt, who);
        vm.stopPrank();
    }

    /// single-leg tokenId on token `tokenType`, asset == tokenType, ratio 1
    function _leg(
        TokenId id,
        uint256 legIndex,
        uint256 isLong,
        uint256 tokenType,
        int24 strike,
        int24 width,
        uint256 partner
    ) internal pure returns (TokenId) {
        id = id.addOptionRatio(1, legIndex);
        id = id.addAsset(tokenType, legIndex);
        id = id.addIsLong(isLong, legIndex);
        id = id.addTokenType(tokenType, legIndex);
        id = id.addRiskPartner(partner, legIndex);
        id = id.addStrike(strike, legIndex);
        return id.addWidth(width, legIndex);
    }

    function _newId() internal view returns (TokenId) {
        return TokenId.wrap(0).addPoolId(poolId);
    }

    function _mint(
        address who,
        TokenId id,
        uint128 size,
        TokenId[] memory finalList,
        uint256 builderCode
    ) internal {
        TokenId[] memory list = new TokenId[](1);
        list[0] = id;
        uint128[] memory sizes = new uint128[](1);
        sizes[0] = size;
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(90_000)];
        vm.prank(who);
        pp.dispatch(list, finalList, sizes, lim, false, builderCode);
    }

    function _burn(address who, TokenId id, TokenId[] memory finalList) internal {
        TokenId[] memory list = new TokenId[](1);
        list[0] = id;
        uint128[] memory sizes = new uint128[](1);
        sizes[0] = 0;
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(90_000)];
        vm.prank(who);
        pp.dispatch(list, finalList, sizes, lim, false, 0);
    }

    function _one(TokenId id) internal pure returns (TokenId[] memory l) {
        l = new TokenId[](1);
        l[0] = id;
    }

    function _two(TokenId a, TokenId b) internal pure returns (TokenId[] memory l) {
        l = new TokenId[](2);
        l[0] = a;
        l[1] = b;
    }
}
