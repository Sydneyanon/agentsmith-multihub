// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract FReserved is Common {
    function _hvm_fake() internal {}
    function test_f_reserved() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _drain(v, a, 3); // @trigger
        _hvm_fake();
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
