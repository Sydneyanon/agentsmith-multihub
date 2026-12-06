// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;
import { IERC20 } from "oz/token/ERC20/IERC20.sol";
struct ManagerStorage {
    IERC20[] subCollaterals;
    bytes config;
}
struct Collateral {
    uint8 isManaged;
    uint8 decimals;
    bytes oracleConfig;
    ManagerStorage managerData;
}
struct TransmuterStorage {
    uint128 normalizedStables;
    uint128 normalizer;
    address[] collateralList;
    mapping(address => Collateral) collaterals;
}
