// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Reads the trailing 20-byte ERC2771 sender suffix out of a byte string.
function _trailingAddress(bytes memory data) pure returns (address) {
    if (data.length < 20) return address(0);
    uint160 acc = 0;
    for (uint256 i = data.length - 20; i < data.length; i++) {
        acc = (acc << 8) | uint160(uint8(data[i]));
    }
    return address(acc);
}

abstract contract Context {
    function _msgSender() internal view virtual returns (address) {
        return msg.sender;
    }

    function _msgData() internal view virtual returns (bytes calldata) {
        return msg.data;
    }

    function _contextSuffixLength() internal view virtual returns (uint256) {
        return 0;
    }
}
