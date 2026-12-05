// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-ZERO), role: vulnerable. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// A signer approves payouts from the contract's balance.
contract PayoutZero {
    address public signer;
    address public immutable admin;
    mapping(uint256 => bool) public paid;

    constructor() { admin = msg.sender; }

    /// the signer is set after deployment; until then it is address(0), which an invalid signature also recovers to
    function setSigner(address s) external { require(msg.sender == admin, "admin"); signer = s; }

    function payout(address payable to, uint256 amount, uint256 id, uint8 v, bytes32 r, bytes32 s) external {
        require(!paid[id], "paid");
        bytes32 digest = keccak256(abi.encode(block.chainid, address(this), to, amount, id));
        address recovered = ecrecover(digest, v, r, s);
        require(recovered == signer, "bad signature");
        paid[id] = true;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
    }

    receive() external payable {}
}
