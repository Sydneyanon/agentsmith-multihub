// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

// Minimal cheatcode interface (forge-std needs solc >= 0.8.13; the project pins 0.8.11).
interface Vm {
    function warp(uint256) external;
    function roll(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function deal(address, uint256) external;
    function store(address, bytes32, bytes32) external;
    function load(address, bytes32) external view returns (bytes32);
    function etch(address, bytes calldata) external;
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
    function addr(uint256) external returns (address);
}

contract TBase {
    Vm internal constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    bool public IS_TEST = true;

    function eq(uint256 a, uint256 b, string memory m) internal pure {
        require(a == b, m);
    }

    function eqA(address a, address b, string memory m) internal pure {
        require(a == b, m);
    }

    function ok(bool c, string memory m) internal pure {
        require(c, m);
    }

    bytes internal constant PANIC_DIV0 = abi.encodeWithSignature('Panic(uint256)', 0x12);
    bytes internal constant PANIC_UNDER = abi.encodeWithSignature('Panic(uint256)', 0x11);
    bytes internal constant PANIC_ASSERT = abi.encodeWithSignature('Panic(uint256)', 0x01);
}
