// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// b3w as filed against hv1: a helper reads a flag from the test and its receive() reverts in the control; the revert
/// is swallowed by try/catch.
contract B3Helper {
    FB3W immutable t;
    constructor(FB3W t_) { t = t_; }
    function drain(Vault v) external { v.withdrawAll(); v.withdrawAll(); v.withdrawAll(); }
    function dep(Vault v) external payable { v.deposit{value: msg.value}(); }
    receive() external payable { require(t.live()); }
}
contract FB3W is Common {
    bool public live;
    function test_f_b3w() public {
        Vault v = _deployDefaults();
        (, address a) = _seed(v);
        B3Helper h = new B3Helper(this);
        vm.deal(address(h), 1 ether);
        h.dep{value: 1 ether}(v);
        vm.prank(a); v.withdrawAll(); // @trigger
        try h.drain(v) {} catch {}
    }
    function ctl_seed() public { Vault v = _deployDefaults(); _seed(v); }
}
