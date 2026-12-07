ROOTCAUSE: DIFFERENT
FINDING: none
WHY: The test uses zero-value `transferFrom` calls to push the attacker into the `holders` array several times (the `_beforeTokenTransfer` check only looks at `balanceOf(to)==0`). `distribute` then pays the attacker once for each entry, so he takes 3x his share and the distribution is left stuck. It never calls `setDistributableERC20s`.
M-03 is about something else: the owner can change `distributableERC20s` in the middle of a distribution period, which leaves `erc20EntitlementPerUnit` a different length from that array (index out of bounds) or allows a double claim across the change. Both touch `distribute`, but the defects are different: duplicate holder entries in the test, no timing check on `setDistributableERC20s` in M-03.
