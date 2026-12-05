// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface INextGenCore {
    function setTokenHash(uint256 _collectionID, uint256 _mintIndex, bytes32 _hash) external;
    function retrievetokenHash(uint256 _tokenId) external view returns (bytes32);
}
