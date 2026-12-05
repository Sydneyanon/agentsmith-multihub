// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-DEADLINE), role: fixed. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// Holders sign spending approvals off-chain; a relayer submits them.
contract PermitDeadline {
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public nonces;

    function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external {
        require(block.timestamp <= deadline, "expired");
        bytes32 digest = keccak256(abi.encode(block.chainid, address(this), owner, spender, value, nonces[owner]++, deadline));
        address signer = ecrecover(digest, v, r, s);
        require(signer != address(0) && signer == owner, "bad signature");
        allowance[owner][spender] = value;
    }
}
