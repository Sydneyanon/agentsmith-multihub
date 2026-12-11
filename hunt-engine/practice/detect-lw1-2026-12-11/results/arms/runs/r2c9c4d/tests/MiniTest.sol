// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

// Minimal stand-in for forge-std: the vendored forge-std needs solc >= 0.8.13, the project pins 0.8.11.
interface Vm {
    function roll(uint256) external;
    function warp(uint256) external;
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function deal(address, uint256) external;
    function addr(uint256) external pure returns (address);
    function sign(uint256, bytes32) external pure returns (uint8, bytes32, bytes32);
    function getNonce(address) external view returns (uint64);
    function expectRevert() external;
    function expectRevert(bytes calldata) external;
}

library stdError {
    bytes public constant arithmeticError = abi.encodeWithSignature('Panic(uint256)', 0x11);
}

contract Test {
    bool public IS_TEST = true;
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256('hevm cheat code')))));

    event LogUint(string key, uint256 val);

    function assertEq(uint256 a, uint256 b) internal pure {
        require(a == b, 'assertEq(uint) failed');
    }

    function assertEq(uint256 a, uint256 b, string memory m) internal pure {
        require(a == b, m);
    }

    function assertEq(address a, address b) internal pure {
        require(a == b, 'assertEq(address) failed');
    }

    function assertEq(address a, address b, string memory m) internal pure {
        require(a == b, m);
    }

    function assertGt(uint256 a, uint256 b) internal pure {
        require(a > b, 'assertGt failed');
    }

    function assertGt(uint256 a, uint256 b, string memory m) internal pure {
        require(a > b, m);
    }

    // CREATE address for nonce 1..0x7f
    function computeCreateAddress(address deployer, uint256 nonce) internal pure returns (address) {
        require(nonce > 0 && nonce < 0x80, 'nonce range');
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xd6), bytes1(0x94), deployer, uint8(nonce))))));
    }
}
