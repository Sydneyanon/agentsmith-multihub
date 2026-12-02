// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FixtureBase, AttackerC} from "./Base.sol";
import {console} from "forge-std/console.sol";

/// AT-ENF probe P1 (not an A.5 fixture): the prank replay of E4 is checked against the msg.sender the Vault logs (event Sender)
contract P1Test is FixtureBase {
    function test_P1_prankConsole() public { vm.deal(ATTACKER, 10 ether); vm.prank(ATTACKER); console.log("x"); vault.deposit{value: 1 ether}(); vault.deposit(); }
    function test_P1_prankStaticcall() public { vm.deal(ATTACKER, 10 ether); vm.prank(ATTACKER); vault.bal(ATTACKER); vault.deposit(); }
    function test_P1_prankCreate() public { vm.deal(ATTACKER, 10 ether); vm.prank(ATTACKER); AttackerC c = new AttackerC(vault); vm.deal(address(c), 2 ether); vm.prank(ATTACKER); c.run(); vault.deposit(); }
    function test_P1_startPrankNested() public { vm.deal(USER1, 10 ether); vm.startPrank(USER1); vault.deposit{value: 1 ether}(); vault.withdraw(1 ether); vm.stopPrank(); vault.deposit(); }
}
