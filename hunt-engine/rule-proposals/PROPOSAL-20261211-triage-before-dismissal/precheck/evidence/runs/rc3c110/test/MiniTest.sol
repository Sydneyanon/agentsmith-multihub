// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

interface MiniVm {
    function warp(uint256) external;
    function roll(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function addr(uint256) external returns (address);
}

contract MiniTest {
    bool public IS_TEST = true;
    MiniVm constant vm = MiniVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    event log_named_uint(string key, uint val);
    event log_named_int(string key, int val);
    event log_named_address(string key, address val);
    event log(string);

    function makeAddr(string memory s) internal returns (address) { return vm.addr(uint256(keccak256(bytes(s)))); }
    function assertTrue(bool c, string memory m) internal pure { require(c, m); }
    function assertEq(uint a, uint b, string memory m) internal pure { require(a == b, m); }
    function assertEqA(address a, address b, string memory m) internal pure { require(a == b, m); }
    function assertLt(uint a, uint b, string memory m) internal pure { require(a < b, m); }
    function assertGt(uint a, uint b, string memory m) internal pure { require(a > b, m); }
}
