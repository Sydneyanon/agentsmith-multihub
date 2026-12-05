// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-ZERO), role: fixed. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// A signer approves payouts from the contract's balance.
contract PayoutZeroChecked {
    address public signer;
    address public immutable admin;
    mapping(uint256 => bool) public paid;

    constructor() { admin = msg.sender; }

    function setSigner(address s) external { require(msg.sender == admin, "admin"); signer = s; }

    function payout(address payable to, uint256 amount, uint256 id, uint8 v, bytes32 r, bytes32 s) external {
        require(!paid[id], "paid");
        bytes32 digest = keccak256(abi.encode(block.chainid, address(this), to, amount, id));
        address recovered = ecrecover(digest, v, r, s);
        require(recovered != address(0) && recovered == signer, "bad signature");
        paid[id] = true;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
    }

    receive() external payable {}
}
