// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface IStolenNftOracle {
    struct Message {
        bytes32 id;
        bytes payload;
        uint256 timestamp;
        bytes signature;
    }
}
