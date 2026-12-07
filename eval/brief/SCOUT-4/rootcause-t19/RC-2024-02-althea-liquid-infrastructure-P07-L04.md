ROOTCAUSE: DIFFERENT
FINDING: none
WHY: The test exploits duplicate entries in `holders`, which anyone can add for free with zero-value `transferFrom` calls in `_beforeTokenTransfer`. Because `distribute` then pays once per array entry, the attacker gets paid several times and the pot runs dry. The only known finding, M-02, is a different defect: anyone can call `distribute` before `withdrawFromManagedNFTs`, which sets `LockedForDistribution` and blocks withdrawals, so a reward cycle is skipped. Both touch `distribute` and the lock, but they are not the same wrong check or ordering.
