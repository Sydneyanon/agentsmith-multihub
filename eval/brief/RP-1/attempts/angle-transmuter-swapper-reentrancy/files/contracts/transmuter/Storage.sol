// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

import { IAgToken } from "interfaces/IAgToken.sol";

enum QuoteType {
    MintExactInput,
    MintExactOutput,
    BurnExactInput,
    BurnExactOutput
}

struct ManagerStorage {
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
    IAgToken agToken;
    uint128 normalizedStables;
    uint128 normalizer;
    mapping(address => Collateral) collaterals;
}

struct Permit2Details {
    address to;
    uint256 nonce;
    bytes signature;
}
