// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

interface IRandomness { function randomFor(address player, uint256 round) external view returns (uint256); }
contract Lottery {
    IRandomness public immutable source;
    mapping(address => uint256) public committedRound;
    uint256 public round;
    constructor(IRandomness s) { source = s; }
    function commit() external payable { require(msg.value == 0.1 ether, "price"); committedRound[msg.sender] = round + 1; }
    function advance() external { round += 1; }
    function reveal() external {
        uint256 r = committedRound[msg.sender];
        require(r != 0 && r <= round, "wait");
        committedRound[msg.sender] = 0;
        if (source.randomFor(msg.sender, r) % 2 == 0) payable(msg.sender).transfer(0.19 ether);
    }
    receive() external payable {}
}
