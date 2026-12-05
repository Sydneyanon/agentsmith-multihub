// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-REPLAY), role: fixed. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// The owner signs withdrawals off-chain; anyone can submit a signed withdrawal.
contract VaultNonce {
    address public immutable owner;
    mapping(address => uint256) public nonces;

    constructor() payable { owner = msg.sender; }

    function withdrawWithSig(address payable to, uint256 amount, uint8 v, bytes32 r, bytes32 s) external {
        bytes32 digest = keccak256(abi.encodePacked(block.chainid, address(this), to, amount, nonces[to]++));
        require(ecrecover(digest, v, r, s) == owner, "bad signature");
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
    }
}
