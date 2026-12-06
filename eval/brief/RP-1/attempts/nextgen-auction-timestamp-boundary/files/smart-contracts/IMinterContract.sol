// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IMinterContract {
    function getAuctionEndTime(uint256 _tokenId) external view returns (uint256);
    function getAuctionStatus(uint256 _tokenId) external view returns (bool);
}
