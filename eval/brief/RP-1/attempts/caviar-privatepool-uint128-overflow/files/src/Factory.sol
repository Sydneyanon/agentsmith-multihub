// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// Minimal Factory stub: pool ownership and protocol fee rate.
contract Factory {
    uint16 public protocolFeeRate;
    mapping(uint256 => address) internal owners;

    function setOwner(uint256 id, address owner) external {
        owners[id] = owner;
    }

    function setProtocolFeeRate(uint16 rate) external {
        protocolFeeRate = rate;
    }

    function ownerOf(uint256 id) external view returns (address) {
        return owners[id];
    }

    receive() external payable {}
}
