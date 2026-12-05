// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface ISafe {
    function isOwner(address owner) external view returns (bool);
}
