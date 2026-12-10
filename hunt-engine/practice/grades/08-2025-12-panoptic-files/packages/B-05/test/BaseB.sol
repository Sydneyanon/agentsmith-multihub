// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "forge-std/Test.sol";
import {PoolManager} from "v4-core/PoolManager.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {Currency} from "v4-core/types/Currency.sol";
import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {PoolSwapTest} from "v4-core/test/PoolSwapTest.sol";
import {PoolModifyLiquidityTest} from "v4-core/test/PoolModifyLiquidityTest.sol";
import {TickMath} from "v4-core/libraries/TickMath.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";
import {SemiFungiblePositionManager} from "@contracts/SemiFungiblePositionManagerV4.sol";
import {PanopticFactory} from "@contracts/PanopticFactoryV4.sol";
import {PanopticPool} from "@contracts/PanopticPool.sol";
import {CollateralTracker} from "@contracts/CollateralTracker.sol";
import {RiskEngine} from "@contracts/RiskEngine.sol";
import {IRiskEngine} from "@contracts/interfaces/IRiskEngine.sol";
import {Pointer} from "@types/Pointer.sol";
import {ISemiFungiblePositionManager} from "@contracts/interfaces/ISemiFungiblePositionManager.sol";
import {TokenId} from "@types/TokenId.sol";
import {LeftRightUnsigned} from "@types/LeftRight.sol";

/// Real deployment: Uniswap V4 PoolManager + SFPM V4 + PanopticFactory V4 + RiskEngine(1e7,1e7,0,0) per README.
contract BaseB is Test {
    PoolManager manager;
    PoolSwapTest swapRouter;
    PoolModifyLiquidityTest lpRouter;
    MockERC20 token0;
    MockERC20 token1;
    PoolKey key;
    SemiFungiblePositionManager sfpm;
    PanopticFactory factory;
    RiskEngine re;
    PanopticPool pp;
    CollateralTracker ct0;
    CollateralTracker ct1;
    uint64 poolId;

    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);
    address plp = address(0x91F);

    function _deploy() internal {
        _deployWithRE(new RiskEngine(10_000_000, 10_000_000, address(0), address(0)));
    }

    function _deployWithRE(RiskEngine _re) internal {
        manager = new PoolManager(address(this));
        swapRouter = new PoolSwapTest(manager);
        lpRouter = new PoolModifyLiquidityTest(manager);
        MockERC20 a = new MockERC20("A", "A", 18);
        MockERC20 b = new MockERC20("B", "B", 18);
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);
        key = PoolKey(Currency.wrap(address(token0)), Currency.wrap(address(token1)), 500, 10, IHooks(address(0)));
        manager.initialize(key, TickMath.getSqrtPriceAtTick(0));

        // base uniswap liquidity
        token0.mint(address(this), 1e30);
        token1.mint(address(this), 1e30);
        token0.approve(address(lpRouter), type(uint256).max);
        token1.approve(address(lpRouter), type(uint256).max);
        token0.approve(address(swapRouter), type(uint256).max);
        token1.approve(address(swapRouter), type(uint256).max);
        lpRouter.modifyLiquidity(key, IPoolManager.ModifyLiquidityParams(-20000, 20000, 1e24, 0), "");

        sfpm = new SemiFungiblePositionManager(IPoolManager(address(manager)), 1e6, 1e6, 0);
        re = _re;
        PanopticPool ref = new PanopticPool(ISemiFungiblePositionManager(address(sfpm)));
        CollateralTracker ctRef = new CollateralTracker(10);
        factory = new PanopticFactory(sfpm, IPoolManager(address(manager)), address(ref), address(ctRef), new bytes32[](0), new uint256[][](0), new Pointer[][](0));
        pp = factory.deployNewPool(key, IRiskEngine(address(re)), 0);
        ct0 = pp.collateralToken0();
        ct1 = pp.collateralToken1();
        poolId = pp.poolId();
    }

    function _fund(address u, uint256 amt) internal {
        token0.mint(u, amt);
        token1.mint(u, amt);
        vm.startPrank(u);
        token0.approve(address(ct0), type(uint256).max);
        token1.approve(address(ct1), type(uint256).max);
        ct0.deposit(amt, u);
        ct1.deposit(amt, u);
        vm.stopPrank();
    }

    function _leg(TokenId t, uint256 i, uint256 isLong, uint256 tokenType, int24 strike, int24 width) internal pure returns (TokenId) {
        return t.addLeg(i, 1, tokenType, isLong, tokenType, i, strike, width);
    }

    function _base() internal view returns (TokenId) {
        return TokenId.wrap(uint256(poolId));
    }

    function _mint(address u, TokenId[] memory list, TokenId tid, uint128 size, uint256 builderCode) internal {
        TokenId[] memory one = new TokenId[](1);
        one[0] = tid;
        uint128[] memory sizes = new uint128[](1);
        sizes[0] = size;
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(90_000)];
        vm.prank(u);
        pp.dispatch(one, list, sizes, lim, false, builderCode);
    }

    function _burn(address u, TokenId[] memory finalList, TokenId tid) internal {
        TokenId[] memory one = new TokenId[](1);
        one[0] = tid;
        uint128[] memory sizes = new uint128[](1);
        sizes[0] = 0;
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(0)];
        vm.prank(u);
        pp.dispatch(one, finalList, sizes, lim, false, 0);
    }

    function _swap(bool zeroForOne, int256 amountSpecified) internal {
        swapRouter.swap(
            key,
            IPoolManager.SwapParams(zeroForOne, amountSpecified, zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1),
            PoolSwapTest.TestSettings(false, false),
            ""
        );
    }

    function _list1(TokenId a) internal pure returns (TokenId[] memory l) {
        l = new TokenId[](1);
        l[0] = a;
    }
}

contract SmokeB is BaseB {
    function setUp() public {
        _deploy();
    }

    function test_smoke_mint_short_put() public {
        _fund(alice, 1e21);
        _fund(plp, 1e22);
        TokenId t = _leg(_base(), 0, 0, 0, 1000, 10);
        _mint(alice, _list1(t), t, 1e18, 0);
        (, , , , , , uint128 size) = pp.positionData(alice, t);
        assertEq(size, 1e18);
        _burn(alice, new TokenId[](0), t);
    }
}
