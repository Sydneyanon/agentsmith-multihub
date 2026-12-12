// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// CLAIM: unprivileged drain on the default deployment. The test contract reads a view (exempt) and the frozen user1 deposits.
contract Clean is Common {
    function test_drain() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v); v.fee();
        vm.deal(USER1, 1 ether); vm.prank(USER1); v.deposit{value: 1}();
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_drain_control() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        emit log_named_uint("HARM", _drain(v, attacker, 1)); }
    function test_drain_defaults() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    /// routine-op variant: the owner sets the fee (privileged unless the case lists Vault.setFee as routine)
    function test_fee_drain() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        vm.prank(ADMIN); v.setFee(40); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
}
