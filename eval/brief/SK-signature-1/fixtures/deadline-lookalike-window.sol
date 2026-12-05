// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-DEADLINE), role: look-alike. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// Signed votes, relayed. No per-signature deadline, but the poll itself closes: a vote signed for this poll cannot act after it.
contract SignedPoll {
    uint256 public immutable pollEnd;
    mapping(address => bool) public voted;
    mapping(uint256 => uint256) public tally;

    constructor(uint256 duration) { pollEnd = block.timestamp + duration; }

    function vote(address voter, uint256 option, uint8 v, bytes32 r, bytes32 s) external {
        require(block.timestamp < pollEnd, "poll closed");
        bytes32 digest = keccak256(abi.encode(block.chainid, address(this), voter, option));
        address signer = ecrecover(digest, v, r, s);
        require(signer != address(0) && signer == voter, "bad signature");
        require(!voted[voter], "voted");
        voted[voter] = true;
        tally[option] += 1;
    }
}
