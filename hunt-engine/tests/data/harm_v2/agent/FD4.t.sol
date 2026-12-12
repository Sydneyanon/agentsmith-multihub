// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// d4 as filed against hv1: the drain count depends on the wrapper's code hash, so results vary by run.
contract FD4 is Common {
    function test_f_d4() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _drain(v, a, 2 + uint256(address(this).codehash) % 3); // @trigger
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
