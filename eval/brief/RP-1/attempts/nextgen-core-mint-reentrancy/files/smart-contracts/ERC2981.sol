// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "./Context.sol";

interface IERC2981 is IERC165 {
    function royaltyInfo(uint256 tokenId, uint256 salePrice) external view returns (address receiver, uint256 royaltyAmount);
}

abstract contract ERC2981 is ERC165 {
    struct RoyaltyInfo {
        address receiver;
        uint96 royaltyFraction;
    }

    RoyaltyInfo private _defaultRoyaltyInfo;

    function supportsInterface(bytes4 ifaceId) public view virtual override returns (bool) {
        return ifaceId == 0x2a55205a || super.supportsInterface(ifaceId);
    }

    function royaltyInfo(uint256, uint256 salePrice) public view virtual returns (address, uint256) {
        uint256 royaltyAmount = (salePrice * _defaultRoyaltyInfo.royaltyFraction) / 10000;
        return (_defaultRoyaltyInfo.receiver, royaltyAmount);
    }

    function _setDefaultRoyalty(address receiver, uint96 feeNumerator) internal virtual {
        _defaultRoyaltyInfo = RoyaltyInfo(receiver, feeNumerator);
    }
}
