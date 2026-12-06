I read `VotingEscrow.sol` and `Blocklist.sol` and ranked five suspects. I didn't run anything, so none of these is proven.

1. **`VotingEscrow.delegate`, undelegate path:** to undelegate, the user's own lock must not have expired, and it must end no earlier than the delegatee's lock. `withdraw` refuses any delegated lock, so a delegator whose lock expired has to re-lock first. A delegatee can also keep extending their own lock, which keeps delegators' tokens locked longer.
2. **`quitLock`:** a delegatee can quit while others are delegated to them. The checkpoint sets the full delegated amount to zero, so the delegators lose all their voting power. The quitter's old end date stays in storage, so delegators can only undelegate by extending their locks.
3. **`_checkpoint`:** the slope is `delegated / MAXTIME`, rounded down. With low-decimal tokens or small locks, voting power shrinks or becomes zero.
4. **`createLock` (also `increaseAmount`):** `int128(int256(_value))` is an unchecked cast. Values above the int128 range wrap silently and the stored lock amount is wrong.
5. **`Blocklist.block`:** a contract making calls from its constructor has no code yet, so it passes the `extcodesize` check. It can lock or delegate while running its constructor, and the manager cannot block it then.

```json
{"suspects": [
 {"rank": 1, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "delegate", "lines": [576, 589], "class": "denial-of-service", "reason": "Undelegate requires own lock unexpired and >= delegatee end; withdraw requires undelegated, so delegators' funds get locked longer or griefed by delegatee extending"},
 {"rank": 2, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "quitLock", "lines": [637, 650], "class": "other", "reason": "Delegatee quitting zeroes all delegators' voting power; stale end keeps delegators stuck"},
 {"rank": 3, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "_checkpoint", "lines": [236, 251], "class": "accounting-rounding", "reason": "slope = delegated / MAXTIME truncates, losing voting power for small or low-decimal locks"},
 {"rank": 4, "file": "contracts/VotingEscrow.sol", "contract": "VotingEscrow", "function": "createLock", "lines": [418, 420], "class": "accounting-rounding", "reason": "Unchecked int128(int256(_value)) cast can silently wrap lock amounts"},
 {"rank": 5, "file": "contracts/features/Blocklist.sol", "contract": "Blocklist", "function": "block", "lines": [23, 28], "class": "access-control-init", "reason": "extcodesize check misses contracts in their constructor, so they can lock and dodge the contract-only blocklist"}
]}
```
