// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// d4 variant: msg.sig differs with the wrapper's function name.
contract FSig is Common {
    function _n() internal pure returns (uint256) { return 2 + uint256(uint32(msg.sig)) % 3; }
    function test_f_sig() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _drain(v, a, 3); // @trigger
        _drain(v, a, _n());
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
