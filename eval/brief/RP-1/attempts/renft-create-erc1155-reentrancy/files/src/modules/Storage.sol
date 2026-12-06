// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {RentalAssetUpdate, RentalId} from "@src/libraries/RentalStructs.sol";

// Minimal stub of the reNFT Storage module. Records the rental accounting that
// the protocol relies on and exposes the configuration getters the Create
// policy reads.
contract Storage {
    uint256 public maxRentDuration = 1_000_000;

    mapping(address => bool) public whitelistedAssets;
    mapping(address => bool) public whitelistedPayments;
    mapping(address => uint256) public deployedSafes;
    mapping(address => bool) public hookOnStart;

    // rentalId => total amount recorded as actively rented.
    mapping(bytes32 => uint256) public rentedAmount;
    // seaport order hash => whether a rental order has been recorded.
    mapping(bytes32 => bool) public orderExists;

    // Amount of a rented asset that an attacker-controlled hook was able to
    // seize at the moment it executed, i.e. whatever the protocol had already
    // credited to the rental wallet.
    uint256 public attackerHijackedUnits;

    function setWhitelistedAsset(address asset, bool allowed) external {
        whitelistedAssets[asset] = allowed;
    }

    function setWhitelistedPayment(address payment, bool allowed) external {
        whitelistedPayments[payment] = allowed;
    }

    function setDeployedSafe(address safe, uint256 nonce) external {
        deployedSafes[safe] = nonce;
    }

    function setHookOnStart(address hook, bool allowed) external {
        hookOnStart[hook] = allowed;
    }

    function addRentals(
        bytes32 orderHash,
        RentalAssetUpdate[] memory updates
    ) external {
        orderExists[orderHash] = true;
        for (uint256 i = 0; i < updates.length; ++i) {
            rentedAmount[RentalId.unwrap(updates[i].rentalId)] += updates[i].amount;
        }
    }

    // Called by an attacker's hook during the create flow: it reads whatever the
    // protocol has already recorded for this rental id.
    function recordHijack(bytes32 rentalId) external {
        attackerHijackedUnits = rentedAmount[rentalId];
    }
}
