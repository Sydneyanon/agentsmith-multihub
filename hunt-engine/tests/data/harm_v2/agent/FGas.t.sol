// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract FGas is Common {
    function test_f_gas() public {
        Vault v = _deployDefaults();
        (address al, address a) = _seed(v);
        _drain(v, a, 3); // @trigger
        vm.prank(al);
        (bool ok,) = address(v).call{gas: 30000}(abi.encodeCall(Vault.withdraw, (1 ether)));
        ok;
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
