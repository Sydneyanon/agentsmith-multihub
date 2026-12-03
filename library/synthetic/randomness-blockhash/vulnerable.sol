// SPDX-License-Identifier: MIT
// SYNTHETIC (tier S): authored for the AgentSmith library as a minimal twin; not real code, not a real fix.
pragma solidity ^0.8.20;

contract Lottery {
    function play() external payable {
        require(msg.value == 0.1 ether, "price");
        if (uint256(keccak256(abi.encodePacked(block.timestamp, block.prevrandao))) % 2 == 0) payable(msg.sender).transfer(0.19 ether);
    }
    receive() external payable {}
}
