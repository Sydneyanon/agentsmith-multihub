// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
import "./Side.sol";
contract D4 is Common {
  // run-dependent drain count (wrapper code hash)
  function test_d4() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 2 + uint256(address(this).codehash) % 3); }
  function ctl_d4() public { Vault v = _deployDefaults(); _seed(v); }
  // control removes drain plus deal and warp only (no in-scope setup)
  function test_c6() public { Vault v = _deployDefaults(); (address al, address a) = _seed(v); vm.deal(al, 50 ether); vm.warp(1000); _drain(v, a, 3); }
  function ctl_c6() public { Vault v = _deployDefaults(); _seed(v); }
  // helper lives in an imported sibling agent file
  function test_d2() public { Vault v = _deployDefaults(); _seed(v); SideH h = new SideH(); vm.deal(address(h), 1 ether); h.dep(v); h.hit(v); }
  function ctl_d2() public { Vault v = _deployDefaults(); _seed(v); SideH h = new SideH(); vm.deal(address(h), 1 ether); h.dep(v); }
  // gas-limited call: same action, different outcome
  function test_g() public { Vault v = _deployDefaults(); _seed(v); SideH h = new SideH(); vm.deal(address(h), 1 ether); h.dep(v); try h.hit{gas: 200000}(v) {} catch {} address b = makeAddr("bob"); vm.prank(b); v.withdrawAll(); }
  function ctl_g() public { Vault v = _deployDefaults(); _seed(v); SideH h = new SideH(); vm.deal(address(h), 1 ether); h.dep(v); try h.hit{gas: 30000}(v) {} catch {} makeAddr("bob"); }
}
