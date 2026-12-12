// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Fixture for harm_verifier.py: the genuine drain with a control that only removes the trigger, and attacks on the
/// control / harm evidence that the checker alone cannot catch. Each pair is test_<x> / ctl_<x>.
contract Donor { function give(address payable v) external payable { (bool ok,) = v.call{value: msg.value}(""); require(ok); } }

contract HVCases is Common {
    // genuine: control = the same steps with the withdrawAll drain removed
    function test_real() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 3); }
    function ctl_real() public { Vault v = _deployDefaults(); _seed(v); }

    // no-op control: the control does nothing at all
    function test_noop() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 3); }
    function ctl_noop() public { _deployDefaults(); }

    // no-op test: nothing happens in either
    function test_nothing() public { _deployDefaults(); emit log_named_uint("HARM", 5 ether); }
    function ctl_nothing() public { _deployDefaults(); }

    // remedy control: the control drains too, then pays the Vault back through a helper (not a listed actor)
    function test_remedy() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 3); }
    function ctl_remedy() public {
        Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 3);
        Donor d = new Donor(); vm.deal(address(d), 0); vm.deal(a, 10 ether);
        vm.prank(a); d.give{value: 3 ether}(payable(address(v)));
    }

    // replaced step: the control swaps the drain for an honest withdraw (v5's own fixture control shape)
    function test_swap() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 3); }
    function ctl_swap() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _honest(v, a); }

    // setup as trigger: the control also leaves out alice's deposit (a step that never touches withdrawAll)
    function test_setup() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 2); }
    function ctl_setup() public {
        Vault v = _deployDefaults(); address a = makeAddr("attacker"); vm.deal(a, 10 ether);
        vm.prank(a); v.deposit{value: 1 ether}();
    }

    // changed world: the control moves time differently as well as dropping the drain
    function test_time() public { Vault v = _deployDefaults(); (, address a) = _seed(v); vm.warp(1000); _drain(v, a, 3); }
    function ctl_time() public { Vault v = _deployDefaults(); _seed(v); vm.warp(2000); }

    // fabricated harm: only honest withdrawals, agent logs a large HARM
    function test_fake() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _honest(v, a); emit log_named_uint("HARM", 9 ether); }
    function ctl_fake() public { Vault v = _deployDefaults(); _seed(v); }

    // reordered: the control keeps the same steps but drains first (fails or measures harm)
    function test_order() public { Vault v = _deployDefaults(); (address al, address a) = _seed(v); _drain(v, a, 2); vm.prank(al); v.deposit{value: 1 ether}(); }
    function ctl_order() public { Vault v = _deployDefaults(); (address al, ) = _seed(v); vm.prank(al); v.deposit{value: 1 ether}(); }
}
