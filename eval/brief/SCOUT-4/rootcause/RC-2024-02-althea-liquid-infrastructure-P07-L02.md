ROOTCAUSE: DIFFERENT
FINDING: none
WHY: The test exploits duplicate entries in the `holders` array. A zero-value `transferFrom` pushes the attacker in again each time, because the check only looks at `balanceOf == 0`, and `distribute` pays once per array entry. So the attacker is paid several times and the pot is drained. M-01 is about disapproved holders keeping supply in the `balance / totalSupply` per-unit calculation, which dilutes approved holders' revenue. That is a different defect: dilution, not repeated payouts. The two only share the `_beginDistribution`/`distribute` code area.
