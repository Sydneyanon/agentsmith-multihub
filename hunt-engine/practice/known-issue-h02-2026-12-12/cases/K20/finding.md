# Message retried after a failed delivery can be executed again and minted twice

**Severity:** High

## Summary

`MessageExecutor.retryMessage` delivers a previously failed message but never sets `consumed[h]`. After a successful retry the message can be executed again through `execute` with the same guardian signatures, minting the bridged amount a second time. Any user can do this with their own transfer.

## Root cause

`execute` marks a message as consumed only on the success branch and sets `failed[h]` otherwise. `retryMessage` delivers the message and clears `failed[h]`, but leaves `consumed[h]` false, so the replay guard in `execute` passes again.

```solidity
function execute(Message calldata m, bytes calldata sigs) external {
    bytes32 h = hashMessage(m);
    require(!consumed[h], "consumed");
    guardianSet.verify(h, sigs);
    (bool ok, ) = address(this).call(abi.encodeCall(this.deliver, (m)));
    if (ok) consumed[h] = true;
    else failed[h] = true;
}

function retryMessage(Message calldata m) external {
    bytes32 h = hashMessage(m);
    require(failed[h], "not failed");
    _deliver(m);
    failed[h] = false; // consumed[h] is never set
}
```

## Attack path

1. The attacker deploys a recipient contract on the rollup whose `onTokenReceived` hook reverts while a toggle is on, and locks 500,000 USDC on mainnet addressed to it.
2. The attacker calls `execute` with the guardian signatures; the hook reverts, `failed[h]` is set and nothing is minted.
3. The attacker turns the toggle off and calls `retryMessage`; 500,000 wUSDC is minted and `failed[h]` is cleared while `consumed[h]` stays false.
4. The attacker calls `execute` again with the same message and signatures; the replay check passes and another 500,000 wUSDC is minted.
5. The attacker bridges 1,000,000 wUSDC back and withdraws it from the mainnet lockbox, taking 500,000 USDC locked by other users.

## Impact

Unbacked wrapped tokens are minted for every message that goes through the retry path, and the excess is redeemed against other users' locked collateral. With the 5M USD daily rate limit the attacker can take up to 5M USD per day until the executor is paused. The planned guardian upgrade only replaces the signature check inside `GuardianSet.verify`; `MessageExecutor` is untouched by it, so messages sent after the upgrade are exposed in exactly the same way.

## Proof of concept

Foundry test `test_retryThenReexecute` in `test/MessageExecutor.t.sol`: lock 500,000 USDC, force the first delivery to fail, retry, then call `execute` again. The recipient ends with 1,000,000 wUSDC and `wUSDC.totalSupply()` exceeds the lockbox balance by 500,000e6.
