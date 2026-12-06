// SPDX-License-Identifier: MIT
pragma solidity ^0.8.4;

/// Minimal MerkleProofLib stub (OpenZeppelin-style multiproof, no assembly).
library MerkleProofLib {
    function _hashPair(bytes32 a, bytes32 b) private pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }

    function verify(bytes32[] memory proof, bytes32 root, bytes32 leaf) internal pure returns (bool) {
        bytes32 h = leaf;
        for (uint256 i = 0; i < proof.length; i++) h = _hashPair(h, proof[i]);
        return h == root;
    }

    function verifyMultiProof(bytes32[] memory proof, bytes32 root, bytes32[] memory leafs, bool[] memory flags)
        internal
        pure
        returns (bool)
    {
        uint256 leavesLen = leafs.length;
        uint256 total = flags.length;
        if (leavesLen + proof.length != total + 1) return false;
        bytes32[] memory hashes = new bytes32[](total);
        uint256 leafPos;
        uint256 hashPos;
        uint256 proofPos;
        for (uint256 i = 0; i < total; i++) {
            bytes32 a = leafPos < leavesLen ? leafs[leafPos++] : hashes[hashPos++];
            bytes32 b = flags[i]
                ? (leafPos < leavesLen ? leafs[leafPos++] : hashes[hashPos++])
                : proof[proofPos++];
            hashes[i] = _hashPair(a, b);
        }
        if (total > 0) return hashes[total - 1] == root;
        if (leavesLen > 0) return leafs[0] == root;
        return proof.length > 0 && proof[0] == root;
    }
}
