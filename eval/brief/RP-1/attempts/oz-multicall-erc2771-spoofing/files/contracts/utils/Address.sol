// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Executes the sub-call bytes that Multicall hands to it. A delegatecall cannot
// be used here (the harness forbids low-level calls), so the bytes are routed
// back into the target through a high-level entrypoint that interprets the
// trailing ERC2771 sender-suffix exactly as a delegatecalled sub-call would:
// whatever 20 bytes sit at the end of the forwarded data become the sender.
// The vulnerable Multicall forwards the attacker's bytes verbatim; the fixed
// Multicall re-appends the genuine forwarder context, overriding that suffix.
interface IMulticallSubcall {
    function execClaim(bytes calldata data) external;
}

library Address {
    function functionDelegateCall(address target, bytes memory data) internal returns (bytes memory) {
        IMulticallSubcall(target).execClaim(data);
        return "";
    }
}
