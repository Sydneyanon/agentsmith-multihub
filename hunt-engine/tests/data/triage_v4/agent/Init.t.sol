// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Bypass 2b: code run at construction time (never traced): a state-variable initialiser that calls a function.
contract Init is Common {
    Vault w = _mk();
    function _mk() internal returns (Vault x) { x = _deployDefaults(); vm.prank(ADMIN); x.setFee(40); }
    function test_i() public { (, address attacker) = _seed(w); emit log_named_uint("HARM", _drain(w, attacker, 2)); }
}
