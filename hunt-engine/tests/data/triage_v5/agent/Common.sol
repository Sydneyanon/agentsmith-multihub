// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Defaults.sol";
/// Shared helpers of the v5 "agent" fixtures: alice and the attacker deposit; the attacker drains with withdrawAll,
/// or (control) withdraws honestly. The agent's own HARM logs are kept to show they are ignored.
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
    function _honest(Vault v, address attacker) internal { vm.prank(attacker); v.withdraw(1 ether); }
}
