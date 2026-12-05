// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

import {Guard} from "../../src/policies/Guard.sol";
import {Enum} from "@safe-contracts/common/Enum.sol";
import {gnosis_safe_set_fallback_handler_selector} from "@src/libraries/RentalConstants.sol";

/// @notice Minimal ERC721 used to represent the rented collectible.
contract MockERC721 {
    mapping(uint256 => address) public ownerOf;

    function mint(address to, uint256 id) external {
        ownerOf[id] = to;
    }

    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from, "not owner");
        require(from == msg.sender, "not authorized");
        ownerOf[id] = to;
    }
}

/**
 * @notice Minimal stand-in for a re-NFT rental Safe.
 *
 *         A real rental Safe routes every `execTransaction` through the Guard's
 *         `checkTransaction` before executing. We model exactly that: the Safe
 *         asks the Guard to vet the call, and only then applies its effect.
 *
 *         `installFallbackHandler` models a self-call to `setFallbackHandler`.
 *         `drainViaFallbackHandler` models the consequence: once a borrower has
 *         installed their own fallback handler, that handler can be used to move
 *         an actively-rented token out of the Safe, bypassing the per-token
 *         rental checks the Guard applies on ordinary transfers.
 */
contract MockRentalSafe {
    address public fallbackHandler;
    MockERC721 public nft;
    uint256 public tokenId;
    address public beneficiary;

    constructor(MockERC721 nft_, uint256 tokenId_, address beneficiary_) {
        nft = nft_;
        tokenId = tokenId_;
        beneficiary = beneficiary_;
    }

    // Models `execTransaction(setFallbackHandler(handler))`: the Guard vets the
    // self-call, then the Safe writes the new handler into its own storage.
    function installFallbackHandler(Guard guard, address handler) external {
        bytes memory data = abi.encodeWithSelector(
            gnosis_safe_set_fallback_handler_selector,
            handler
        );

        guard.checkTransaction(
            address(this),
            0,
            data,
            Enum.Operation.Call,
            0,
            0,
            0,
            address(0),
            payable(address(0)),
            "",
            address(0)
        );

        fallbackHandler = handler;
    }

    // Models the hijack enabled by a borrower-controlled fallback handler: the
    // actively-rented token is transferred out to the borrower's address.
    function drainViaFallbackHandler() external {
        if (fallbackHandler != address(0)) {
            nft.transferFrom(address(this), beneficiary, tokenId);
        }
    }
}
