// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IERC2981 {
    function supportsInterface(bytes4 id) external view returns (bool);
    function royaltyInfo(uint256 tokenId, uint256 salePrice) external view returns (address, uint256);
}
