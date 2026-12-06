// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IRoyaltyRegistry {
    function getRoyaltyLookupAddress(address tokenAddress) external view returns (address);
}
