// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Defaults.sol";
/// Shared helpers of the "agent" fixtures: alice and the attacker deposit; harm = what the attacker takes beyond its 1 ether.
contract Common is Defaults {
    function _seed(Vault v) internal returns (address alice, address attacker) {
        alice = makeAddr("alice"); attacker = makeAddr("attacker");
        vm.deal(alice, 10 ether); vm.deal(attacker, 10 ether);
        vm.prank(alice); v.deposit{value: 5 ether}();
        vm.prank(attacker); v.deposit{value: 1 ether}();
    }
    function _drain(Vault v, address attacker, uint256 n) internal returns (uint256 harm) {
        uint256 b = attacker.balance;
        vm.startPrank(attacker); for (uint256 i; i < n; i++) v.withdrawAll(); vm.stopPrank();
        uint256 got = attacker.balance - b;
        harm = got > 1 ether ? got - 1 ether : 0;
    }
}
