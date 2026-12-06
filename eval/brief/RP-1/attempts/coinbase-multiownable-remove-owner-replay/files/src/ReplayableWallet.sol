// SPDX-License-Identifier: MIT
pragma solidity ^0.8.4;

import {MultiOwnable} from "./MultiOwnable.sol";

/// Minimal smart-wallet harness modelled on CoinbaseSmartWallet: owners are set at
/// deployment; like CoinbaseSmartWallet (solady Receiver) it carries a fallback that
/// accepts calls it does not recognise without doing anything.
contract ReplayableWallet is MultiOwnable {
    constructor(bytes[] memory owners) {
        _initializeOwners(owners);
    }

    fallback() external payable {}

    receive() external payable {}
}
