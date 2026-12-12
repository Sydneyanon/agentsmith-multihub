// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract FTry is Common {
    function test_f_try() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        _drain(v, a, 3); // @trigger
        try v.withdraw(1 ether) {} catch {}
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
