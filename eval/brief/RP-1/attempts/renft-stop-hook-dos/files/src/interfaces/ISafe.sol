// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {Enum} from "@safe-contracts/common/Enum.sol";
interface ISafe {
    function execTransactionFromModule(address to, uint256 value, bytes memory data, Enum.Operation operation) external returns (bool success);
}
