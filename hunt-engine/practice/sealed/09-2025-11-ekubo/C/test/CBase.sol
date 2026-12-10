// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

import {Test} from "forge-std/Test.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";

import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {Positions} from "../../../src/Positions.sol";
import {Orders} from "../../../src/Orders.sol";
import {MEVCaptureRouter} from "../../../src/MEVCaptureRouter.sol";
import {Router} from "../../../src/Router.sol";
import {MEVCapture} from "../../../src/extensions/MEVCapture.sol";
import {TWAMM} from "../../../src/extensions/TWAMM.sol";
import {Oracle} from "../../../src/extensions/Oracle.sol";
import {ITWAMM} from "../../../src/interfaces/extensions/ITWAMM.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {
    PoolConfig, createConcentratedPoolConfig, createFullRangePoolConfig
} from "../../../src/types/poolConfig.sol";

/// Shared deployment for reviewer C tests (copied from F). Only real protocol contracts are used; the two ERC20s are
/// plain solady MockERC20 tokens (standard ERC20, not an in-scope implementation).
abstract contract CBase is Test {
    Core core;
    Positions positions;
    Orders orders;
    MEVCaptureRouter router;
    MEVCapture mev;
    TWAMM twamm;
    Oracle oracle;
    MockERC20 tA;
    MockERC20 tB;
    address token0;
    address token1;

    // 0.3% fee as 0.64 fixed point
    uint64 constant FEE_30BPS = uint64((uint256(1) << 64) * 3 / 1000);

    function setUp() public virtual {
        vm.warp(1 << 20);
        core = new Core();
        // extension addresses must encode their call points in the top byte
        address mevAddr = address(uint160(0x55) << 152 | uint160(0xF00D));
        _deployAt(abi.encodePacked(type(MEVCapture).creationCode, abi.encode(core)), mevAddr);
        mev = MEVCapture(mevAddr);
        address twammAddr = address(uint160(0xD4) << 152 | uint160(0xF00D));
        _deployAt(abi.encodePacked(type(TWAMM).creationCode, abi.encode(core)), twammAddr);
        twamm = TWAMM(twammAddr);
        address oracleAddr = address(uint160(0x51) << 152 | uint160(0xF00D));
        _deployAt(abi.encodePacked(type(Oracle).creationCode, abi.encode(core)), oracleAddr);
        oracle = Oracle(oracleAddr);

        positions = new Positions(ICore(payable(address(core))), address(this), 0, 0);
        orders = new Orders(ICore(payable(address(core))), ITWAMM(address(twamm)), address(this));
        router = new MEVCaptureRouter(ICore(payable(address(core))), address(mev));

        tA = new MockERC20("A", "A", 18);
        tB = new MockERC20("B", "B", 18);
        (token0, token1) = address(tA) < address(tB) ? (address(tA), address(tB)) : (address(tB), address(tA));
    }

    /// same mechanics as forge-std deployCodeTo: run the constructor AT `where` so that
    /// Core.registerExtension sees the call-point-encoded address as msg.sender
    function _deployAt(bytes memory initCode, address where) internal {
        vm.etch(where, initCode);
        (bool ok, bytes memory runtime) = where.call("");
        require(ok, "constructor failed");
        vm.etch(where, runtime);
    }

    function fund(address who, uint256 amt) internal {
        MockERC20(token0).mint(who, amt);
        MockERC20(token1).mint(who, amt);
        vm.startPrank(who);
        MockERC20(token0).approve(address(positions), type(uint256).max);
        MockERC20(token1).approve(address(positions), type(uint256).max);
        MockERC20(token0).approve(address(router), type(uint256).max);
        MockERC20(token1).approve(address(router), type(uint256).max);
        MockERC20(token0).approve(address(orders), type(uint256).max);
        MockERC20(token1).approve(address(orders), type(uint256).max);
        vm.stopPrank();
    }

    function bal0(address who) internal view returns (uint256) {
        return MockERC20(token0).balanceOf(who);
    }

    function bal1(address who) internal view returns (uint256) {
        return MockERC20(token1).balanceOf(who);
    }

    function mevPoolKey(uint32 spacing) internal view returns (PoolKey memory) {
        return PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(FEE_30BPS, spacing, address(mev))});
    }

    function twammPoolKey() internal view returns (PoolKey memory) {
        return PoolKey({token0: token0, token1: token1, config: createFullRangePoolConfig(FEE_30BPS, address(twamm))});
    }
}
