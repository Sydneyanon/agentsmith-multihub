// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract ReservoirOracle {
    struct Message {
        bytes32 id;
        bytes payload;
        uint256 timestamp;
        bytes signature;
    }
}

contract Pair {
    address public nft;

    function nftBuy(uint256[] calldata, uint256, uint256) external payable returns (uint256) {
        return 0;
    }

    function nftSell(uint256[] calldata, uint256, uint256, bytes32[][] calldata, ReservoirOracle.Message[] calldata)
        external
        returns (uint256)
    {
        return 0;
    }
}
