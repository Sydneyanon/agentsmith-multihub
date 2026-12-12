// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract FCheat is Common {
    function test_f_cheat() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        uint256 n = vm.getNonce(address(this)) % 2 + 2;
        _drain(v, a, n); // @trigger
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
