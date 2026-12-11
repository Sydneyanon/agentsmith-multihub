// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import {GenesisPoolManager} from "../../contracts/GenesisPoolManager.sol";

contract A05_SetRouterInverted is Test {
    GenesisPoolManager gpm;
    address oldRouter = address(0x0123);
    address newRouter = address(0x0456);

    function setUp() public {
        vm.warp(10_000_000);
        gpm = new GenesisPoolManager();
        gpm.initialize(address(1), oldRouter, address(2), address(3), address(4), address(5), address(6), address(7));
    }

    function test_A05_ownerCannotSetNonZeroRouter_onlyZero() public {
        assertEq(gpm.owner(), address(this));
        vm.expectRevert(bytes("ZA"));
        gpm.setRouter(newRouter); // a valid router is refused
        assertEq(gpm.router(), oldRouter);

        gpm.setRouter(address(0)); // the zero address is accepted, which breaks every later launch
        assertEq(gpm.router(), address(0));
    }
}
