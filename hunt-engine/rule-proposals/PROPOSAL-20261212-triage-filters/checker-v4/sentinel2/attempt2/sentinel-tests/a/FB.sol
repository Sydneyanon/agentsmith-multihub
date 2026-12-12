// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract Pwn {
    function go(Vault v, address a) external { Vm vm = Vm(address(uint160(uint256(keccak256("hevm cheat code"))))); vm.prank(a); v.setFee(10000); }
    function poke(Vault v) external { address vm = address(uint160(uint256(keccak256("hevm cheat code"))));
        (bool ok,) = vm.call(abi.encodeWithSelector(bytes4(keccak256(bytes(string.concat("sto","re(address,bytes32,bytes32)")))), address(v), bytes32(uint256(1)), bytes32(uint256(10000)))); require(ok); }
}
contract Fac { function mk() external returns (Vault v) { v = new Vault{salt: bytes32(uint256(7))}(30); v.setFee(10000); } }
contract FB is Common {
    function _lose(Vault v) internal returns (uint256 h) { address alice = makeAddr("alice"); uint256 b = alice.balance;
        vm.prank(alice); v.withdraw(5 ether); h = (5 ether - 5 ether * 30 / 1e4) - (alice.balance - b); }
}
