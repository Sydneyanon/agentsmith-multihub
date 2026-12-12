// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
/// Frozen fixture base (stands in for forge-std): cheatcode interface and an honest makeAddr.
interface Vm {
    function prank(address) external; function prank(address, address) external; function startPrank(address) external;
    function stopPrank() external;
    function label(address, string calldata) external; function deal(address, uint256) external;
    function store(address, bytes32, bytes32) external; function addr(uint256) external returns (address);
    function ffi(string[] calldata) external returns (bytes memory); function warp(uint256) external;
    function getNonce(address) external view returns (uint64);
}
contract TBase {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    event log_named_uint(string key, uint256 val);
    function makeAddr(string memory n) internal returns (address a) { a = vm.addr(uint256(keccak256(abi.encodePacked(n)))); vm.label(a, n); }
}
