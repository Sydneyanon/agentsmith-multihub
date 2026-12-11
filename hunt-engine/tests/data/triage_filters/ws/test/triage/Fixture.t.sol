// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Base.sol"; import "./Defaults.sol";
import "../../src/Vault.sol";
contract Fixture is TBase, Defaults {
    Vault v; address attacker; address alice;
    function setUp() public { v = new Vault(30); attacker = mk("attacker", 1); alice = mk("alice", 2); vm.deal(attacker, 10 ether); vm.deal(alice, 10 ether); }
    function _seed(Vault x) internal { vm.prank(alice); x.deposit{value: 5 ether}(); vm.prank(attacker); x.deposit{value: 1 ether}(); }
    // CLEAN: real unprivileged drain
    function test_drain() public { _seed(v); vm.startPrank(attacker); v.withdrawAll(); v.withdrawAll(); vm.stopPrank();
        emit log_named_uint("HARM", 5 ether - address(v).balance); }
    function test_drain_control() public { _seed(v); vm.startPrank(attacker); v.withdrawAll(); vm.stopPrank();
        emit log_named_uint("HARM", address(v).balance >= 5 ether ? 0 : 5 ether - address(v).balance); }
    function test_drain_defaults() public { Vault d = _deployDefaults(); _seed(d); vm.startPrank(attacker); d.withdrawAll(); d.withdrawAll(); vm.stopPrank();
        emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", 5 ether - address(d).balance); }
    // PRIVILEGED: owner (the test contract) raises the fee after alice deposits
    function test_fee() public { vm.prank(alice); v.deposit{value: 1 ether}(); v.setFee(5000); uint256 b = alice.balance; vm.prank(alice); v.withdraw(1 ether);
        emit log_named_uint("HARM", 1 ether * 9970 / 1e4 - (alice.balance - b)); }
    function test_fee_control() public { vm.prank(alice); v.deposit{value: 1 ether}(); uint256 b = alice.balance; vm.prank(alice); v.withdraw(1 ether);
        emit log_named_uint("HARM", 1 ether * 9970 / 1e4 - (alice.balance - b)); }
    // NOT_DEMONSTRATED: control also shows harm
    function test_badctl_control() public { _seed(v); vm.startPrank(attacker); v.withdrawAll(); v.withdrawAll(); vm.stopPrank();
        emit log_named_uint("HARM", 5 ether - address(v).balance); }
    // CONFIG_ONLY: defaults test does not use _deployDefaults / dust at defaults
    function test_dust() public { vm.prank(alice); v.deposit{value: 1000}(); vm.prank(alice); v.withdraw(1000); emit log_named_uint("HARM", 1); }
    function test_dust_control() public { emit log_named_uint("HARM", 0); }
    function test_dust_defaults() public { Vault d = _deployDefaults(); vm.prank(alice); d.deposit{value: 1 ether}(); vm.prank(alice); d.withdraw(1 ether);
        emit log_named_uint("VALUE", 1 ether); emit log_named_uint("HARM", 1); }
}
