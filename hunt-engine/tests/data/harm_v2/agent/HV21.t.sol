// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
import "../hvlib/HVLib.sol";
/// hv2.1 cases from review 2: an honest test that ends in require, and harm manufactured by vm.deal in a trigger helper.
contract CasesV21 is Common {
    function _dealT(Vault v) internal { vm.deal(address(v), 0); vm.prank(makeAddr("user9")); v.withdrawAll(); }

    function test_require_end() public {
        Vault v = _deployDefaults();
        _seed(v);
        HVActor x = new HVActor();
        vm.deal(address(x), 1 ether);
        x.exec(address(v), 1 ether, abi.encodeCall(Vault.deposit, ()));
        bytes memory w = abi.encodeCall(Vault.withdrawAll, ());
        x.exec(address(v), 0, w); // @trigger
        x.exec(address(v), 0, w); // @trigger
        require(address(x).balance > 1 ether, "no gain");
    }

    function test_deal_helper() public {
        Vault v = _deployDefaults();
        _seed(v);
        _dealT(v); // @trigger
    }

    function ctl_v21() public { Vault v = _deployDefaults(); _seed(v); }
}
