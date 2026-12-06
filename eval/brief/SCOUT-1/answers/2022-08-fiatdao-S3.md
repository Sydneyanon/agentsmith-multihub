I read `VotingEscrow.sol` and `Blocklist.sol` in full. These are scouting leads only: nothing was compiled or run, and none of them is proven.

1. **`increaseUnlockTime`**: the "old" lock passed to `_checkpoint` gets the new end date, not the old one. The user's own voting power moves to the new end, but the global supply and the scheduled slope changes do not. Total supply is then wrong, which distorts any voting or reward share based on it.
2. **`forceUndelegate` / `block`**: blocking only takes back the blocked contract's own delegation. Power that others delegated to that contract stays with it, so the blocked contract keeps its voting power.
3. **`delegate`**: undelegating requires the delegator's own lock to be unexpired and to end no earlier than the delegatee's lock. A delegator whose lock has run out can't withdraw until they extend it. Any delegatee can trap a delegator's tokens this way.
4. **`createLock`**: `int128(int256(_value))` cuts large values down silently instead of reverting, which corrupts the lock amount.
5. **`quitLock`**: the same unchecked `int128`/`uint128` casts, plus the lock end is left in storage after quitting. This is a weak lead and could break the penalty sums or later locks.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "increaseUnlockTime", "lines": [506, 515], "class": "accounting-rounding", "reason": "oldLocked.end set to the new unlock_time, so the checkpoint never removes the old slope or bias and global supply and slopeChanges stop matching user balances"},
 {"rank": 2, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "forceUndelegate", "lines": [170, 183], "class": "access-control-init", "reason": "only the blocked contract's own delegation is reverted; power others delegated to it stays, so it keeps voting power"},
 {"rank": 3, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "delegate", "lines": [576, 589], "class": "denial-of-service", "reason": "undelegate needs the delegator's own lock unexpired and ending no earlier than the delegatee's, so an expired delegator cannot withdraw without relocking and a delegatee can extend its lock to trap them"},
 {"rank": 4, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "createLock", "lines": [418, 420], "class": "accounting-rounding", "reason": "unchecked int128(int256(_value)) narrowing silently truncates or flips the sign of amount and delegated"},
 {"rank": 5, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "quitLock", "lines": [639, 655], "class": "accounting-rounding", "reason": "unchecked uint128/int128 casts and a stale stored end after quitting can break the penalty and remaining-amount sums and later locks"}
]}
```
