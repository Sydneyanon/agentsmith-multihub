// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
interface Vm {
    function prank(address) external; function startPrank(address) external; function stopPrank() external;
    function label(address, string calldata) external; function deal(address, uint256) external;
    function store(address, bytes32, bytes32) external; function addr(uint256) external returns (address);
}
contract TBase {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    event log_named_uint(string key, uint256 val);
    function mk(string memory n, uint256 k) internal returns (address a) { a = vm.addr(k); vm.label(a, n); }
}
