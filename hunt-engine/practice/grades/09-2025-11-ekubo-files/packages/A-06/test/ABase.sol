// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test} from "forge-std/Test.sol";
import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {TWAMM} from "../../../src/extensions/TWAMM.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {Orders} from "../../../src/Orders.sol";
import {Positions} from "../../../src/Positions.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PoolConfig, createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {OrderKey} from "../../../src/types/orderKey.sol";
import {createOrderConfig} from "../../../src/types/orderConfig.sol";
import {MIN_TICK, MAX_TICK} from "../../../src/math/constants.sol";

/// Plain ERC20 used only as a pool token (standard behaviour: balances change only on transfer/transferFrom).
contract AToken {
    string public name = "T";
    string public symbol = "T";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        if (allowance[f][msg.sender] != type(uint256).max) allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

/// Deploys the real in-scope contracts. The only cheatcode used for deployment is deployCodeTo, to place the TWAMM
/// extension at an address whose top byte encodes its call points (this is how any deployer must mine the address).
abstract contract ABase is Test {
    Core core;
    TWAMM twamm;
    Orders orders;
    Positions positions;
    AToken token0;
    AToken token1;
    PoolKey poolKey;

    address owner = makeAddr("owner");
    address lp = makeAddr("lp");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    uint64 constant FEE = uint64((uint256(1) << 64) / 100); // 1%

    function setUp() public virtual {
        vm.warp(1 << 20);
        core = new Core();
        // TWAMM call points: afterInitializePool(128) | beforeSwap(64) | beforeUpdatePosition(16) | beforeCollectFees(4)
        address twammAddr = address(uint160(0xD4) << 152 | uint160(0x1234));
        deployCodeTo("src/extensions/TWAMM.sol:TWAMM", abi.encode(core), twammAddr);
        twamm = TWAMM(twammAddr);
        orders = new Orders(core, ITWAMM(twammAddr), owner);
        positions = new Positions(core, owner, 0, 0);

        AToken a = new AToken();
        AToken b = new AToken();
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);

        poolKey = PoolKey(address(token0), address(token1), createFullRangePoolConfig(FEE, twammAddr));
        core.initializePool(poolKey, 0);

        address[3] memory users = [lp, alice, bob];
        for (uint256 i; i < 3; i++) {
            token0.mint(users[i], 1e30);
            token1.mint(users[i], 1e30);
            vm.startPrank(users[i]);
            token0.approve(address(positions), type(uint256).max);
            token1.approve(address(positions), type(uint256).max);
            token0.approve(address(orders), type(uint256).max);
            token1.approve(address(orders), type(uint256).max);
            vm.stopPrank();
        }

        vm.prank(lp);
        positions.mintAndDeposit(poolKey, MIN_TICK, MAX_TICK, 1e21, 1e21, 0);
    }

    function _orderKey(bool sellToken1, uint64 start, uint64 end) internal view returns (OrderKey memory) {
        return OrderKey(address(token0), address(token1), createOrderConfig(FEE, sellToken1, start, end));
    }
}
