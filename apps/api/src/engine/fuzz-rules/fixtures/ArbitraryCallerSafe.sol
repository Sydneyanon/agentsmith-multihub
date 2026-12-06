// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
// RULES-1 fixture (synthetic, written for the fuzz-rules tests; no third-party code).
// FIXED (R16): never calls the token users approved, and refuses transfer/transferFrom/approve selectors.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}
contract ArbitraryCallerSafe {
    IERC20Min public token;
    constructor(address token_) { token = IERC20Min(token_); }
    /// "zap": take the user's tokens, then run the caller's swap call
    function zap(uint256 amount, address target, bytes calldata data) external {
        require(target != address(token), "token target");
        bytes4 sel = bytes4(data);
        require(sel != 0x23b872dd && sel != 0xa9059cbb && sel != 0x095ea7b3, "token selector");
        if (amount > 0) require(token.transferFrom(msg.sender, address(this), amount));
        (bool ok, ) = target.call(data);
        require(ok, "call failed");
    }
}
