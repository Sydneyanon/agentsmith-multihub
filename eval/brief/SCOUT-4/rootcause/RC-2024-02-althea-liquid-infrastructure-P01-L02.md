ROOTCAUSE: DIFFERENT
FINDING: none
WHY: The test shows a precision-loss bug in `_beginDistribution`. `entitlement = balance / supply` is computed with an 18-decimal supply, so a 6-decimal revenue token's per-unit entitlement rounds down to 0 and all the revenue stays in the contract.
M-01 is about a different defect: disapproved holders still count in `totalSupply`, which dilutes what approved holders get. It does not involve truncation or token decimals.
The two only share the same line of code, and that is not enough for a "same root cause" match.
