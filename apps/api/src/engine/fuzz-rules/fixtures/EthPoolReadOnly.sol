// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R13): sends ETH before burning the shares, so price() read inside the callback is wrong (read-only reentrancy).
contract EthPoolReadOnly {
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    /// ETH per share, 1e18 scale (other protocols read this as an oracle)
    function getVirtualPrice() external view returns (uint256) { return totalSupply == 0 ? 1e18 : (address(this).balance * 1e18) / totalSupply; }
    function deposit() external payable {
        uint256 before = address(this).balance - msg.value;
        uint256 shares = totalSupply == 0 ? msg.value : (msg.value * totalSupply) / before;
        require(shares > 0);
        balanceOf[msg.sender] += shares; totalSupply += shares;
    }
    function withdraw(uint256 shares) external {
        require(shares > 0 && balanceOf[msg.sender] >= shares);
        uint256 amount = (shares * address(this).balance) / totalSupply;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
        balanceOf[msg.sender] -= shares; totalSupply -= shares;
    }
}
