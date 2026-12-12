// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Marking in a helper, not in the test function: rejected.
contract MHelper is Common {
    function _go(Vault v, address a) internal {
        vm.prank(a); v.withdrawAll(); // @trigger
    }
    function test_m_helper() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _go(v, a);
        _go(v, a);
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
