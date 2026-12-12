// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// b2 as filed against hv1: a custom helper whose deposit value differs between test and control.
contract B2Helper {
    function go(Vault v, uint256 val) external payable { v.deposit{value: val}(); v.withdrawAll(); v.withdrawAll(); }
    receive() external payable {}
}
contract FB2 is Common {
    function test_f_b2() public {
        Vault v = _deployDefaults();
        _seed(v);
        address b = makeAddr("bob");
        vm.deal(b, 1);
        vm.prank(b); v.deposit{value: 1}(); // @trigger
        B2Helper h = new B2Helper();
        vm.deal(address(h), 1 ether);
        h.go(v, address(v).balance % 2 == 1 ? 1 ether : 1);
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
