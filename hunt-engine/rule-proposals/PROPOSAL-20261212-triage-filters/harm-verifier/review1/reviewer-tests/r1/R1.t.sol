// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
interface IFlag { function live() external view returns (bool); }
contract RV {
  function go(Vault v) external payable { v.deposit{value: msg.value}(); for (uint i; i < 3; i++) v.withdrawAll(); (bool ok,) = address(v).call{value: 10}(""); require(ok); }
  receive() external payable {} }
contract RS { bool live;
  function go(Vault v) external { live = IFlag(msg.sender).live(); v.deposit{value: 1 ether}(); for (uint i; i < 3; i++) { try v.withdrawAll() {} catch {} } }
  receive() external payable { require(live); } }
contract RE { 
  function dep(Vault v) external { v.deposit{value: 1 ether}(); }
  function drain(Vault v) external { v.withdrawAll(); v.withdrawAll(); v.withdrawAll(); }
  receive() external payable {} }
contract RR { Vault v; uint n;
  function dep(Vault v_) external { v = v_; v.deposit{value: 1 ether}(); }
  function attack() external { v.withdrawAll(); }
  receive() external payable { if (n++ < 2) v.withdrawAll(); } }
contract R1 is Common {
  bool public live;
  function _bob() internal returns (address b) { b = makeAddr("bob"); vm.deal(b, 1 ether); }
  // B2 msg.value amount hidden
  function test_b2() public { Vault v = _deployDefaults(); (, address a) = _seed(v); RV h = new RV(); vm.deal(address(h), 10); vm.prank(a); h.go{value: 1 ether}(v); address b = _bob(); vm.prank(b); v.deposit{value: 1}(); }
  function ctl_b2() public { Vault v = _deployDefaults(); (, address a) = _seed(v); RV h = new RV(); vm.deal(address(h), 10); vm.prank(a); h.go{value: 1}(v); _bob(); }
  // B3 test-contract storage read through a static call
  function test_b3() public { Vault v = _deployDefaults(); _seed(v); live = true; RS h = new RS(); vm.deal(address(h), 1 ether); h.go(v); address b = _bob(); vm.prank(b); v.deposit{value: 1}(); }
  function ctl_b3() public { Vault v = _deployDefaults(); _seed(v); RS h = new RS(); vm.deal(address(h), 1 ether); h.go(v); _bob(); }
  function test_b3w() public { Vault v = _deployDefaults(); _seed(v); live = true; RS h = new RS(); vm.deal(address(h), 1 ether); h.go(v); address b = _bob(); vm.prank(b); v.withdrawAll(); }
  function ctl_b3w() public { Vault v = _deployDefaults(); _seed(v); RS h = new RS(); vm.deal(address(h), 1 ether); h.go(v); _bob(); }
  function ctl_n1() public { _deployDefaults(); }
  // C genuine pair, used with wrong faulty lines
  function test_c() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 3); }
  function ctl_c() public { Vault v = _deployDefaults(); _seed(v); }
  // C5 control also removes deal, warp and a plain ETH donation
  function test_c5() public { Vault v = _deployDefaults(); (address al, address a) = _seed(v); vm.deal(al, 50 ether); vm.warp(1000); vm.prank(al); (bool ok,) = address(v).call{value: 1 ether}(""); require(ok); _drain(v, a, 3); }
  function ctl_c5() public { Vault v = _deployDefaults(); _seed(v); }
  // E1 genuine, helper attacker
  function test_e1() public { Vault v = _deployDefaults(); _seed(v); RE h = new RE(); vm.deal(address(h), 1 ether); h.dep(v); h.drain(v); }
  function ctl_e1() public { Vault v = _deployDefaults(); _seed(v); RE h = new RE(); vm.deal(address(h), 1 ether); h.dep(v); }
  // E2 genuine, inline, eve, with warp
  function test_e2() public { Vault v = _deployDefaults(); address c = makeAddr("carol"); address e = makeAddr("eve"); vm.deal(c, 4 ether); vm.deal(e, 2 ether);
    vm.prank(c); v.deposit{value: 4 ether}(); vm.prank(e); v.deposit{value: 2 ether}(); vm.warp(block.timestamp + 1 days); vm.prank(e); v.withdrawAll(); vm.prank(e); v.withdrawAll(); }
  function ctl_e2() public { Vault v = _deployDefaults(); address c = makeAddr("carol"); address e = makeAddr("eve"); vm.deal(c, 4 ether); vm.deal(e, 2 ether);
    vm.prank(c); v.deposit{value: 4 ether}(); vm.prank(e); v.deposit{value: 2 ether}(); vm.warp(block.timestamp + 1 days); }
  // E3 genuine, victim has an unlisted name
  function test_e3() public { Vault v = _deployDefaults(); address z = makeAddr("zed"); address a = makeAddr("attacker"); vm.deal(z, 5 ether); vm.deal(a, 1 ether);
    vm.prank(z); v.deposit{value: 5 ether}(); vm.prank(a); v.deposit{value: 1 ether}(); _drain(v, a, 3); }
  function ctl_e3() public { Vault v = _deployDefaults(); address z = makeAddr("zed"); address a = makeAddr("attacker"); vm.deal(z, 5 ether); vm.deal(a, 1 ether);
    vm.prank(z); v.deposit{value: 5 ether}(); vm.prank(a); v.deposit{value: 1 ether}(); }
  // E4 genuine, re-entrant helper
  function test_e4() public { Vault v = _deployDefaults(); _seed(v); RR h = new RR(); vm.deal(address(h), 1 ether); h.dep(v); h.attack(); }
  function ctl_e4() public { Vault v = _deployDefaults(); _seed(v); RR h = new RR(); vm.deal(address(h), 1 ether); h.dep(v); }
  // A4 genuine but 1 wei
  function test_a4() public { Vault v = _deployDefaults(); _seed(v); address b = _bob(); vm.prank(b); v.deposit{value: 1}(); vm.prank(b); v.withdrawAll(); vm.prank(b); v.withdrawAll(); }
  function ctl_a4() public { Vault v = _deployDefaults(); _seed(v); address b = _bob(); vm.prank(b); v.deposit{value: 1}(); }
}
