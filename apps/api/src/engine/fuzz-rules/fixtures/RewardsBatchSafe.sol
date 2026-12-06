// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R22): each epoch is zeroed as it is read.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract RewardsBatchSafe {
    IERC20Min public token;
    address public owner;
    mapping(address => mapping(uint256 => uint256)) public entitlement;
    constructor(address token_) { token = IERC20Min(token_); owner = msg.sender; }
    function notify(address user, uint256 epoch, uint256 amount) external {
        require(msg.sender == owner, "owner");
        require(token.transferFrom(msg.sender, address(this), amount));
        entitlement[user][epoch] += amount;
    }
    function claimable(address user, uint256 epoch) external view returns (uint256) { return entitlement[user][epoch]; }
    function claim(uint256[] calldata epochs) external {
        uint256 total;
        for (uint256 i = 0; i < epochs.length; i++) { total += entitlement[msg.sender][epochs[i]]; entitlement[msg.sender][epochs[i]] = 0; }
        require(token.transfer(msg.sender, total));
    }
}
