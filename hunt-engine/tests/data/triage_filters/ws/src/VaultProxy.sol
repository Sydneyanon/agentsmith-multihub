// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
/// Synthetic fixture: minimal delegating proxy (implementation held as an immutable, no storage slot).
contract VaultProxy {
    address private immutable impl;
    constructor(address i) { impl = i; }
    fallback() external payable {
        address i = impl;
        assembly {
            calldatacopy(0, 0, calldatasize())
            let r := delegatecall(gas(), i, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch r case 0 { revert(0, returndatasize()) } default { return(0, returndatasize()) }
        }
    }
}
