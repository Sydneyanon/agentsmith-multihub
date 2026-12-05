// SPDX-License-Identifier: MIT
// Synthetic fixture for SK-signature-1 (M-SIG-DOMAIN), role: vulnerable. Written for the candidate's pre-registration; not real code.
pragma solidity ^0.8.20;

/// EIP-712 style signed transfers of internal credit.
contract CachedDomain {
    bytes32 private constant TYPEHASH = keccak256("Transfer(address from,address to,uint256 amount,uint256 nonce)");
    mapping(address => uint256) public credit;
    mapping(address => uint256) public nonces;
    /// computed once at deployment and never recomputed: after a chain fork both chains accept the same signatures
    bytes32 private immutable DOMAIN_SEPARATOR;

    constructor() { DOMAIN_SEPARATOR = _build(); }

    function _domainSeparator() private view returns (bytes32) { return DOMAIN_SEPARATOR; }

    function transferWithSig(address from, address to, uint256 amount, uint8 v, bytes32 r, bytes32 s) external {
        bytes32 structHash = keccak256(abi.encode(TYPEHASH, from, to, amount, nonces[from]++));
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", _domainSeparator(), structHash));
        address signer = ecrecover(digest, v, r, s);
        require(signer != address(0) && signer == from, "bad signature");
        credit[from] -= amount;
        credit[to] += amount;
    }

    function _build() private view returns (bytes32) {
        return keccak256(abi.encode(keccak256("EIP712Domain(uint256 chainId,address verifyingContract)"), block.chainid, address(this)));
    }
}
