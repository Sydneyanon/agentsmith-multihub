// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Minimal stand-in for OpenZeppelin ECDSA (v4.9 API surface used by the target).
library ECDSA {
    function toTypedDataHash(bytes32 domainSeparator, bytes32 structHash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    function recover(bytes32 hash, bytes memory signature) internal pure returns (address) {
        require(signature.length == 65, "ECDSA: invalid signature length");
        bytes32 r;
        bytes32 s;
        uint8 v;
        for (uint256 i = 0; i < 32; ++i) {
            r |= bytes32(uint256(uint8(signature[i]))) << (8 * (31 - i));
            s |= bytes32(uint256(uint8(signature[32 + i]))) << (8 * (31 - i));
        }
        v = uint8(signature[64]);
        address signer = ecrecover(hash, v, r, s);
        require(signer != address(0), "ECDSA: invalid signature");
        return signer;
    }
}
