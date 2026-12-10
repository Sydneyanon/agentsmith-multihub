// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {TWAMM} from "../../../src/extensions/TWAMM.sol";
import {Orders} from "../../../src/Orders.sol";
import {Positions} from "../../../src/Positions.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";
import {BMockToken as HuntMockToken} from "./BMockToken.sol";

/// B-01: TWAMM.handleForwardData adds "amount sold" for time that passed BEFORE the order started
/// when an order is modified twice before its start time. Real protocol contracts only; tokens are plain ERC20 mocks.
contract B01_AmountSoldPreStart is Test {
    Core core;
    TWAMM twamm;
    Orders orders;
    Positions positions;
    HuntMockToken t0;
    HuntMockToken t1;
    PoolKey poolKey;
    address user = address(0xBEEF);
    address lp = address(0xA11CE);

    uint64 constant FEE = uint64((uint256(1) << 64) / 100); // 1%

    function setUp() public {
        vm.warp(1 << 24); // multiple of 4096
        core = new Core();
        address twammAddr = address(uint160(0xd4) << 152);
        deployCodeTo("src/extensions/TWAMM.sol:TWAMM", abi.encode(ICore(payable(address(core)))), twammAddr);
        twamm = TWAMM(twammAddr);
        orders = new Orders(ICore(payable(address(core))), ITWAMM(twammAddr), address(this));
        positions = new Positions(ICore(payable(address(core))), address(this), 0, 0);

        HuntMockToken a = new HuntMockToken("A", "A", 18);
        HuntMockToken b = new HuntMockToken("B", "B", 18);
        (t0, t1) = address(a) < address(b) ? (a, b) : (b, a);

        poolKey = PoolKey({token0: address(t0), token1: address(t1), config: createFullRangePoolConfig(FEE, twammAddr)});
        core.initializePool(poolKey, 0);

        // liquidity so the order really executes
        t0.mint(lp, 1e30);
        t1.mint(lp, 1e30);
        vm.startPrank(lp);
        t0.approve(address(positions), type(uint256).max);
        t1.approve(address(positions), type(uint256).max);
        positions.mintAndDeposit(poolKey, MIN_TICK, MAX_TICK, 1e24, 1e24, 0);
        vm.stopPrank();

        t0.mint(user, 1e30);
        vm.prank(user);
        t0.approve(address(orders), type(uint256).max);
    }

    function test_B01_amountSoldInflatedByPreStartTime() public {
        uint64 start = uint64(block.timestamp + 2048); // step 256
        uint64 end = uint64(block.timestamp + 8192); // step 4096
        OrderKey memory key =
            OrderKey({token0: address(t0), token1: address(t1), config: createOrderConfig(FEE, false, start, end)});

        uint112 amount = 1e18;
        vm.prank(user);
        (uint256 id,) = orders.mintAndIncreaseSellAmount(key, amount, type(uint112).max);

        // 1000 seconds later, still 1048 seconds BEFORE the order starts, the user tops up
        vm.warp(block.timestamp + 1000);
        assertLt(block.timestamp, start);
        vm.prank(user);
        orders.increaseSellAmount(id, key, amount, type(uint112).max);

        // nothing can have been sold yet: the order has not started
        (uint112 saleRate, uint256 amountSold,,) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, key);
        emit log_named_uint("saleRate", saleRate);
        emit log_named_uint("amountSold before start (should be 0)", amountSold);
        assertGt(amountSold, 0, "amountSold > 0 before the order started");
        // expected bogus = saleRate1 * 1000 / 2^32 with saleRate1 = 1e18 * 2^32 / 6144 -> ~1.627e17
        assertApproxEqRel(amountSold, uint256(amount) * 1000 / 6144, 1e15);

        // after the order ends, amountSold exceeds everything the user ever deposited
        vm.warp(end + 1);
        (, uint256 amountSoldEnd,,) = orders.executeVirtualOrdersAndGetCurrentOrderInfo(id, key);
        emit log_named_uint("total deposited", 2 * uint256(amount));
        emit log_named_uint("amountSold at end", amountSoldEnd);
        assertGt(amountSoldEnd, 2 * uint256(amount), "reported sold > total deposited");

        // proceeds are NOT affected (reward-rate accounting is separate): collect works and user is not paid for phantom sales
        vm.prank(user);
        uint128 proceeds = orders.collectProceeds(id, key);
        emit log_named_uint("proceeds token1", proceeds);
        assertLt(proceeds, 2 * uint256(amount));
    }
}
