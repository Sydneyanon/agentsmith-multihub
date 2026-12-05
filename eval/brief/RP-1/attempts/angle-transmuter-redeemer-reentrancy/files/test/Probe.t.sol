// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import { Redeemer } from "contracts/transmuter/facets/Redeemer.sol";

contract ProbeTest is Test {
    Redeemer redeemer;

    function setUp() public {
        redeemer = new Redeemer();
    }

    function test_deploys() public {
        assertTrue(address(redeemer) != address(0));
    }
}
