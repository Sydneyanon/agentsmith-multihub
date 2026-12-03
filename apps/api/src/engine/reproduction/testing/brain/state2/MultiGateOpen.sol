// SYNTHETIC twin of MultiGateIndirect: setLimit has no gate. Expected: v1 and v2 both ask spend <- setLimit.
pragma solidity ^0.8.0;
contract MultiGateOpen {
    uint256 public limit = 10; uint256 public spent;
    function setLimit(uint256 l) external { limit = l; }
    function spend(uint256 v) external { require(spent + v <= limit, "limit"); spent += v; }
}
