// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "../utils/Context.sol";
import "../utils/Multicall.sol";
import "../utils/Address.sol";

// A contract that combines Multicall with ERC2771 meta-transaction support
// (trusted-forwarder sender recovery) and performs sender-dependent bookkeeping.
contract Vault is Context, Multicall, IMulticallSubcall {
    mapping(address => uint256) public credited;
    address public lastClaimer;
    address private immutable _trustedForwarder;

    constructor(address trustedForwarder_) {
        _trustedForwarder = trustedForwarder_;
    }

    function isTrustedForwarder(address forwarder) public view returns (bool) {
        return forwarder == _trustedForwarder;
    }

    // Normal entrypoint: credits the ERC2771-resolved sender of this call.
    function claim() external {
        _recordClaim(_msgSender());
    }

    // Entrypoint reached for each Multicall sub-call. The effective sender is the
    // trailing 20-byte ERC2771 suffix of the forwarded bytes, mirroring how a
    // delegatecalled sub-call reads _msgSender() from its own calldata suffix.
    function execClaim(bytes calldata data) external override {
        require(msg.sender == address(this));
        _recordClaim(_trailingAddress(data));
    }

    function _recordClaim(address s) internal {
        credited[s] += 1;
        lastClaimer = s;
    }

    function _msgSender() internal view override returns (address) {
        if (isTrustedForwarder(msg.sender) && msg.data.length >= 20) {
            return _trailingAddress(msg.data);
        }
        return super._msgSender();
    }

    function _contextSuffixLength() internal view override returns (uint256) {
        return 20;
    }
}
