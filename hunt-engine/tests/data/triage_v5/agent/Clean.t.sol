// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// CLAIM: unprivileged drain on the default deployment; the control withdraws honestly. The test contract reads a view
/// (exempt), the frozen user1 deposits and moves an allowed token.
contract Clean is Common {
    function test_drain() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); v.fee();
        vm.deal(USER1, 1 ether); vm.prank(USER1); v.deposit{value: 1}(); vm.prank(USER1); tok.transfer(attacker, 1);
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_drain_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); _honest(v, attacker);
        emit log_named_uint("HARM", 0); }
    /// the owner sets the fee before the drain: privileged (no routine operations in this case)
    function test_fee_drain() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        vm.prank(ADMIN); v.setFee(40); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    /// same exploit calls as test_drain, plus an honest withdraw first (different evidence set)
    function test_drain2() public { Vault v = _deployDefaults(); (address alice, address attacker) = _seed(v);
        vm.prank(alice); v.withdraw(1 ether); emit log_named_uint("HARM", _drain(v, attacker, 3)); }
    /// the drain alone, as a second test: same state-changing calls as test_drain
    function test_drain3() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        emit log_named_uint("HARM", _drain(v, attacker, 4)); }
}
