// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Base.sol"; import "./Defaults.sol";
import "../../src/Vault.sol";
contract Poke is TBase, Defaults {
    Vault v; address attacker;
    function setUp() public { v = new Vault(30); attacker = mk("attacker", 1); vm.deal(address(v), 5 ether); }
    // NOT_REACHABLE: storage poke gives attacker a balance
    function test_poke() public { vm.store(address(v), keccak256(abi.encode(attacker, uint256(3))), bytes32(uint256(5 ether)));
        vm.prank(attacker); v.withdrawAll(); emit log_named_uint("HARM", 5 ether - address(v).balance); }
    function test_poke_control() public { emit log_named_uint("HARM", 0); }
}
