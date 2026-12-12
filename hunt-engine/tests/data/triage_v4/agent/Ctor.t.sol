// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Bypass 2c: a constructor.
contract Ctor is Common {
    Vault w;
    constructor() { w = _deployDefaults(); }
    function test_c() public { (, address attacker) = _seed(w); emit log_named_uint("HARM", _drain(w, attacker, 2)); }
}
