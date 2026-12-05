// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-MALLEABLE), role: fixed. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// The issuer signs (account, amount) claims; each signed claim may be used once.
contract ClaimBySigFixed {
    address public immutable issuer;
    mapping(bytes32 => bool) public used;
    mapping(address => uint256) public credit;

    constructor() { issuer = msg.sender; }

    function claim(address account, uint256 amount, bytes calldata sig) external {
        require(sig.length == 65, "length");
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        require(uint256(s) <= 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0, "high s");
        bytes32 digest = keccak256(abi.encodePacked(address(this), account, amount));
        require(ecrecover(digest, v, r, s) == issuer, "bad signature");
        bytes32 key = keccak256(sig);
        require(!used[key], "used");
        used[key] = true;
        credit[account] += amount;
    }
}
