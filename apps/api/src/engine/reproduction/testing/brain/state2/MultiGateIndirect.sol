// SYNTHETIC (brain-hypotheses-state/2, lesson L1). The writer's body runs only under `if (confirmAndCheck(op)) _;`, and the caller
// check inside is indirect (an index read for msg.sender, compared with 0). Expected: v1 asks spend <- setLimit (the defect);
// v2 records setLimit's write as caller_guarded UNKNOWN and asks nothing (missing information).
pragma solidity ^0.8.0;
contract MultiGateIndirect {
    mapping(address => uint256) internal ownerIndex; uint256 public required; uint256 public limit; uint256 public spent;
    mapping(bytes32 => uint256) internal confirmations;
    constructor() { ownerIndex[msg.sender] = 1; required = 1; limit = 10; }
    modifier onlyMany(bytes32 op) { if (confirmAndCheck(op)) _; }
    function confirmAndCheck(bytes32 op) internal returns (bool) {
        uint256 idx = ownerIndex[msg.sender];
        if (idx == 0) return false;
        confirmations[op] += 1;
        return confirmations[op] >= required;
    }
    function setLimit(uint256 l) external onlyMany(keccak256(msg.data)) { limit = l; }
    function spend(uint256 v) external { require(spent + v <= limit, "limit"); spent += v; }
}
