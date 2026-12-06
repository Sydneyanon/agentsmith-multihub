// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {ERC721} from "solmate/tokens/ERC721.sol";
import {IStolenNftOracle} from "./interfaces/IStolenNftOracle.sol";

/// Minimal private pool stub: deposit pulls the NFTs from the caller.
contract PrivatePool {
    struct MerkleMultiProof {
        bytes32[] proof;
        bool[] flags;
    }

    address public nft;
    uint256 public price;

    constructor(address _nft, uint256 _price) {
        nft = _nft;
        price = _price;
    }

    receive() external payable {}

    function deposit(uint256[] calldata tokenIds, uint256 baseTokenAmount) external payable {
        require(msg.value == baseTokenAmount, "BAD_VALUE");
        for (uint256 i = 0; i < tokenIds.length; i++) {
            ERC721(nft).transferFrom(msg.sender, address(this), tokenIds[i]);
        }
    }

    function buy(uint256[] calldata, uint256[] calldata, MerkleMultiProof memory)
        external
        payable
        returns (uint256, uint256, uint256)
    {
        return (0, 0, 0);
    }

    function sell(uint256[] calldata tokenIds, uint256[] calldata, MerkleMultiProof memory, IStolenNftOracle.Message[] memory)
        external
        returns (uint256, uint256, uint256)
    {
        for (uint256 i = 0; i < tokenIds.length; i++) {
            ERC721(nft).transferFrom(msg.sender, address(this), tokenIds[i]);
        }
        return (0, 0, 0);
    }

    function change(
        uint256[] memory inputTokenIds,
        uint256[] memory,
        MerkleMultiProof memory,
        IStolenNftOracle.Message[] memory,
        uint256[] memory outputTokenIds,
        uint256[] memory,
        MerkleMultiProof memory
    ) external payable returns (uint256, uint256, uint256) {
        for (uint256 i = 0; i < inputTokenIds.length; i++) {
            ERC721(nft).transferFrom(msg.sender, address(this), inputTokenIds[i]);
        }
        for (uint256 i = 0; i < outputTokenIds.length; i++) {
            ERC721(nft).transferFrom(address(this), msg.sender, outputTokenIds[i]);
        }
        return (0, 0, 0);
    }
}
