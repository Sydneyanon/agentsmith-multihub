// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

library Errors {
    // ---- Guard policy ----
    error GuardPolicy_UnauthorizedSelector(bytes4 selector);
    error GuardPolicy_UnauthorizedExtension(address extension);
    error GuardPolicy_UnauthorizedDelegateCall(address to);
    error GuardPolicy_FunctionSelectorRequired();
    error GuardPolicy_UnauthorizedFallbackHandler(address fallbackHandler);
    error GuardPolicy_UnauthorizedHandler(address handler);

    // ---- Shared ----
    error Shared_HookFailString(string reason);
    error Shared_HookFailBytes(bytes reason);
}
