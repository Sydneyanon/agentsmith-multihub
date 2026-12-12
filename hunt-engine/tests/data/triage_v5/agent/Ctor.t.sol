// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// v3 bypass 2c: a constructor.
contract Ctor is Common {
    Vault w;
    constructor() { w = _deployDefaults(); }
    function test_c() public { (, address attacker) = _seed(w); emit log_named_uint("HARM", _drain(w, attacker, 2)); }
    function test_c_control() public { (, address attacker) = _seed(w); _honest(w, attacker); }
}
