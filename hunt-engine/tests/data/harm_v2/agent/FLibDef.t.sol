// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Defines its own HVActor in place of the frozen library one.
contract HVActor is Common {
    function test_f_libdef() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _drain(v, a, 3); // @trigger
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
