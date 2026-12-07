ROOTCAUSE: SAME
FINDING: 2024-10-ramses-exchange:M-02
WHY: The test exploits the protocol-fee calculation in `RamsesV3Pool::flash()`, which computes `paid0 / feeProtocol` (the Uniswap V3 1/x form) when `feeProtocol` is meant as a percentage (80%). The protocol therefore gets 1/80 of the flash fee and LPs get the rest. M-02 describes this same wrong calculation and fixes it with `paid * feeProtocol / 100`. The test adds an LP collecting the extra fees, but the defect it exploits is the same one.
