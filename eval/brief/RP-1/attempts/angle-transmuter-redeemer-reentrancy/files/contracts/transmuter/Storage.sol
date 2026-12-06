// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

struct ManagerStorage {
    address[] subCollaterals;
    bytes config;
}

struct Collateral {
    uint8 isManaged;
    uint8 isMintLive;
    uint8 isBurnLive;
    uint8 decimals;
    uint8 onlyWhitelisted;
    uint216 normalizedStables;
    uint64[] xFeeMint;
    int64[] yFeeMint;
    uint64[] xFeeBurn;
    int64[] yFeeBurn;
    bytes oracleConfig;
    bytes whitelistData;
    ManagerStorage managerData;
}

struct TransmuterStorage {
    address agToken;
    uint8 isRedemptionLive;
    uint128 normalizedStables;
    uint128 normalizer;
    address[] collateralList;
    uint64[] xRedemptionCurve;
    int64[] yRedemptionCurve;
    mapping(address => Collateral) collaterals;
    mapping(address => uint256) isTrusted;
    mapping(address => uint256) isSellerTrusted;
}
