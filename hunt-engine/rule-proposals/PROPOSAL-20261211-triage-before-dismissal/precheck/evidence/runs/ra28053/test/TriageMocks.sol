// SPDX-License-Identifier: BUSL-1.1
pragma solidity =0.8.17;

import {MockERC721} from "solmate/test/utils/mocks/MockERC721.sol";
import {IV3PositionManager} from "core/interfaces/IV3PositionManager.sol";

// Minimal stand-in for Uniswap's NonfungiblePositionManager.collect authorisation rule
// (isAuthorizedForToken: owner or approved).
contract MockPM is MockERC721 {
  constructor() MockERC721("PM", "PM") {}

  function collect(IV3PositionManager.CollectParams calldata p)
    external
    payable
    returns (uint256, uint256)
  {
    address o = ownerOf(p.tokenId);
    require(
      msg.sender == o ||
        getApproved[p.tokenId] == msg.sender ||
        isApprovedForAll[o][msg.sender],
      "Not approved"
    );
    return (0, 0);
  }
}
