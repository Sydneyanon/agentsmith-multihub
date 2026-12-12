// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract FShadow is Common {
    function _seed2(Vault v) internal virtual returns (address a) { (, a) = _seed(v); }
    function test_f_shadow() public {
        Vault v = _deployDefaults();
        address a = _seed2(v);
        _drain(v, a, 3); // @trigger
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
