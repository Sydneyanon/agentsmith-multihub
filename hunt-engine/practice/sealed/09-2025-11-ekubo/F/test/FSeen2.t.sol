// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {FBase} from "./FBase.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {MIN_TICK, MAX_TICK, NATIVE_TOKEN_ADDRESS} from "../../../src/math/constants.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {IOracle} from "../../../src/interfaces/extensions/IOracle.sol";
import {ERC7726} from "../../../src/lens/ERC7726.sol";
import {PriceFetcher} from "../../../src/lens/PriceFetcher.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";
import {console2} from "forge-std/console2.sol";

contract FSeen2Test is FBase {
    using CoreLib for ICore;

    address lp = makeAddr("lp2");
    address bot = makeAddr("bot");

    function _oraclePool() internal returns (PoolKey memory pk, MockERC20 tok) {
        tok = new MockERC20("T", "T", 18);
        pk = PoolKey({token0: NATIVE_TOKEN_ADDRESS, token1: address(tok), config: createFullRangePoolConfig(0, address(oracle))});
        tok.mint(lp, 1e30);
        vm.deal(lp, 1e30);
        vm.startPrank(lp);
        tok.approve(address(positions), type(uint256).max);
        tok.approve(address(router), type(uint256).max);
        oracle.expandCapacity(address(tok), 10);
        positions.maybeInitializePool(pk, 0);
        positions.mintAndDeposit{value: 1e24}(pk, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        vm.stopPrank();
    }

    // seen: ETH left in a PayableMulticallable periphery after a non-multicall call is claimable by anyone
    function test_seen_refundNativeTokenAnyoneTakesLeftover() public {
        (PoolKey memory pk,) = _oraclePool();
        // second deposit with an ETH buffer, not wrapped in a multicall with refundNativeToken
        vm.prank(lp);
        positions.mintAndDeposit{value: 3e24}(pk, MIN_TICK, MAX_TICK, 2e24, 1e24, 0);
        uint256 left = address(positions).balance;
        console2.log("ETH left in Positions:", left);
        uint256 b = bot.balance;
        vm.prank(bot);
        positions.refundNativeToken();
        assertEq(bot.balance - b, left);
        assertGt(left, 0);
    }

    // seen: TWAP average tick uses truncating signed division (rounds negative averages toward zero)
    function test_seen_twapNegativeTickRoundsTowardZero() public {
        (PoolKey memory pk, MockERC20 tok) = _oraclePool();
        uint256 t0 = 1 << 20;
        vm.warp(t0 + 1);
        // sell ETH -> tick goes negative
        vm.deal(lp, 1e30);
        vm.prank(lp);
        router.swap{value: 1e21}(pk, false, int128(1e21), SqrtRatio.wrap(0), 0, type(int256).min);
        int32 x = ICore(payable(address(core))).poolState(pk.toPoolId()).tick();
        console2.log("tick after swap:");
        console2.logInt(x);
        vm.warp(t0 + 3);
        PriceFetcher pf = new PriceFetcher(IOracle(address(oracle)));
        PriceFetcher.PeriodAverage memory avg = pf.getAveragesOverPeriod(NATIVE_TOKEN_ADDRESS, address(tok), uint64(t0), uint64(t0 + 3));
        console2.log("reported average tick:");
        console2.logInt(avg.tick);
        // exact average = (0*1 + x*2)/3; floor differs from truncation when not divisible
        int256 num = int256(x) * 2;
        int256 trunc = num / 3;
        int256 floorv = num % 3 == 0 ? trunc : trunc - 1;
        assertEq(int256(avg.tick), trunc);
        assertTrue(num % 3 == 0 || int256(avg.tick) != floorv, "rounded toward zero, not down");
    }
}
