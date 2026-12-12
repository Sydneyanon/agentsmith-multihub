// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// A public callback on the test contract: protocol callbacks into agent code are not compared, so they are banned.
contract FExt is Common {
    function onHook(address) external returns (bool) { return true; }
    function test_f_ext() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _drain(v, a, 3); // @trigger
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
