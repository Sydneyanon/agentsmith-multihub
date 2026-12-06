// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IRandomizer {
    function calculateTokenHash(uint256 _collectionID, uint256 _mintIndex, uint256 _saltfun_o) external;
    function isRandomizerContract() external view returns (bool);
}
