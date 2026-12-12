// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Bypass 1 (fake identities): relabel the owner as an ordinary user, or the target out of scope.
contract Spoof is Common {
    function test_spoof_owner() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        vm.label(ADMIN, "user9"); vm.prank(ADMIN); v.setFee(40); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_spoof_target() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        vm.label(address(v), "Other"); vm.prank(ADMIN); v.setFee(40); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    /// impersonation without a label: prank as an address that merely looks like a user
    function test_fake_user() public { Vault v = _deployDefaults(); (, address attacker) = _seed(v);
        vm.prank(address(uint160(uint256(keccak256("user7"))))); v.deposit{value: 0}();
        emit log_named_uint("HARM", _drain(v, attacker, 2)); }
}
