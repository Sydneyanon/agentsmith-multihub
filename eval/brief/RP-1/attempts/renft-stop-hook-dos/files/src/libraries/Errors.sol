// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
library Errors {
    error StopPolicy_CannotStopOrder(uint256 time, address stopper);
    error Shared_OrderTypeNotSupported(uint8 orderType);
    error StopPolicy_ReclaimFailed();
    error Shared_DisabledHook(address hook);
    error Shared_NonRentalHookItem(uint256 itemIndex);
    error Shared_HookFailString(string revertReason);
    error Shared_HookFailBytes(bytes revertData);
}
