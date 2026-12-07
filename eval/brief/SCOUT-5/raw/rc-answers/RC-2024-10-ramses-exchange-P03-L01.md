ROOTCAUSE: SAME
FINDING: 2024-10-ramses-exchange:M-02
WHY: The test exploits the same defect M-02 describes. `RamsesV3Pool::flash()` works out the protocol fee as `paid / feeProtocol` (the Uniswap V3 1/x form), although `feeProtocol` is a percentage (80). The protocol is therefore credited fee/80, or 1.25%, instead of 80%. The test asserts exactly `protoGot == fee/80`. It adds a framing step in which an LP harvests the extra fees and a swap is run for contrast, but the wrong calculation underneath is the same one.
