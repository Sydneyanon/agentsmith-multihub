// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// VULNERABLE (R16): executes caller-chosen target + calldata while users have approved this contract.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract ArbitraryCaller {
    IERC20Min public token;
    constructor(address token_) { token = IERC20Min(token_); }
    /// "zap": take the user's tokens, then run the caller's swap call
    function zap(uint256 amount, address target, bytes calldata data) external {

        if (amount > 0) require(token.transferFrom(msg.sender, address(this), amount));
        (bool ok, ) = target.call(data);
        require(ok, "call failed");
    }
}
