// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-REPLAY), role: look-alike. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// The owner signs withdrawals off-chain; anyone can submit a signed withdrawal.
contract SigView {
    address public immutable owner;
    mapping(address => uint256) public nonces;

    constructor() payable { owner = msg.sender; }

    /// ERC-1271 style check: answers whether the owner signed this hash. It changes no state, so a repeated signature authorises nothing.
    function isValidSignature(bytes32 hash, uint8 v, bytes32 r, bytes32 s) external view returns (bytes4) {
        return ecrecover(hash, v, r, s) == owner ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}
