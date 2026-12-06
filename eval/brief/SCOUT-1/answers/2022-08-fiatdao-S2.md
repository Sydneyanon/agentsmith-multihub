I found five suspects, all but one in `VotingEscrow.sol`. I only read the code and ran nothing, so none of these is proven.

1. **`createLock`**: when a lock owner quits or withdraws, `delegated` still holds what others delegated to them. A new `createLock` adds to that leftover, so the owner gets voting power for those tokens again. The delegators can also take their power back by undelegating, so the same tokens are counted twice.
2. **`increaseUnlockTime`**: for a lock the owner has not delegated, the old lock passed to the checkpoint is given the new end date. The global slope bookkeeping is never moved, so total supply drops while user balances do not.
3. **`forceUndelegate`**: it only moves the blocked contract's own delegation back to itself. Votes other users delegated to the blocked contract stay with it.
4. **`delegate`**: undelegating requires the owner's lock to end no earlier than the delegatee's. The delegatee can push their end date out, which forces delegators to lock longer to get their funds back.
5. **`quitLock`**: a delegatee who quits wipes out the voting power of everyone delegating to them, until each of them undelegates.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "createLock", "lines": [410, 423], "class": "governance", "reason": "Stale locked_.delegated from other users' delegations survives quit/withdraw and is re-counted on createLock, double voting power"},
 {"rank": 2, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "increaseUnlockTime", "lines": [506, 514], "class": "accounting-rounding", "reason": "oldLocked.end overwritten with new unlock_time so checkpoint never moves slope changes; totalSupply diverges from balances"},
 {"rank": 3, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "forceUndelegate", "lines": [170, 183], "class": "access-control-init", "reason": "Blocking only undelegates the contract's own lock; votes delegated to the blocked contract remain usable"},
 {"rank": 4, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "delegate", "lines": [576, 589], "class": "denial-of-service", "reason": "Undelegate requires own end >= delegatee end; delegatee extending lock forces delegators into longer locks"},
 {"rank": 5, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "quitLock", "lines": [639, 650], "class": "governance", "reason": "Delegatee quitting zeroes delegated voting power of all delegators and leaves stale delegated in storage"}
]}
```
