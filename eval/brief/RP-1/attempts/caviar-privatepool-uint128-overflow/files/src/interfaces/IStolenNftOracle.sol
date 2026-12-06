// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IStolenNftOracle {
    struct Message {
        bytes32 id;
        bytes payload;
        uint256 timestamp;
        bytes signature;
    }

    function validateTokensAreNotStolen(address tokenAddress, uint256[] calldata tokenIds, Message[] calldata messages)
        external;
}
