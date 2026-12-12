// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// v3 bypass 2: the owner acts in setUp.
contract Setup is Common {
    Vault v;
    function setUp() public { v = _deployDefaults(); vm.prank(ADMIN); v.setFee(40); }
    function test_s() public { (, address attacker) = _seed(v); emit log_named_uint("HARM", _drain(v, attacker, 2)); }
    function test_s_control() public { (, address attacker) = _seed(v); _honest(v, attacker); }
}
