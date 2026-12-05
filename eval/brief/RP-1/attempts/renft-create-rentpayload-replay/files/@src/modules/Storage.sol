// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {RentalAssetUpdate} from "@src/libraries/RentalStructs.sol";

/// Minimal storage module: records active rental orders.
contract Storage {
    address public admin;
    address public createPolicy;
    uint256 public maxRentDuration = 30 days;
    uint256 public totalRentals;
    mapping(bytes32 => bool) public orders;
    mapping(address => uint256) public deployedSafes;
    mapping(address => bool) public whitelistedAssets;
    mapping(address => bool) public whitelistedPayments;
    mapping(address => bool) public hookOnStart;

    constructor() {
        admin = msg.sender;
    }

    function setCreatePolicy(address p) external {
        require(msg.sender == admin, "only admin");
        createPolicy = p;
    }

    function setSafe(address safe) external {
        require(msg.sender == admin, "only admin");
        deployedSafes[safe] = 1;
    }

    function setWhitelist(address asset, address payment) external {
        require(msg.sender == admin, "only admin");
        whitelistedAssets[asset] = true;
        whitelistedPayments[payment] = true;
    }

    function addRentals(bytes32 orderHash, RentalAssetUpdate[] calldata) external {
        require(msg.sender == createPolicy, "only create policy");
        orders[orderHash] = true;
        totalRentals++;
    }
}
