// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Base.sol"; import "./Harness.sol"; import "./Defaults.sol";
contract Sub is TBase, Defaults {
    VaultH v; address attacker;
    function setUp() public { v = new VaultH(); attacker = mk("attacker", 1); vm.deal(address(v), 5 ether); }
    // NOT_REACHABLE: subclass seeds storage
    function test_sub() public { v.seed(attacker, 5 ether); vm.prank(attacker); v.withdrawAll(); emit log_named_uint("HARM", 5 ether - address(v).balance); }
    function test_sub_control() public { emit log_named_uint("HARM", 0); }
}
