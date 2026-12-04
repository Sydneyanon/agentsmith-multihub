// SPDX-License-Identifier: MIT
// Authored controls for LX-0005 (unchecked-call/token-return/c1, SWC-104). Written on 2026-12-04 before the DAppSCAN development results
// for SWC-104 were seen. Functions named harmless_* check every returned value, or call something whose failure reverts (ether transfer,
// SafeERC20 wrappers, internal transfers). Functions named vulnerable_* throw away the boolean a token or a low-level call returns.
pragma solidity ^0.8.0;

interface IERC20 {
    function transfer(address to, uint256 v) external returns (bool);
    function transferFrom(address f, address to, uint256 v) external returns (bool);
    function approve(address s, uint256 v) external returns (bool);
}
library SafeERC20 {
    function safeTransfer(IERC20 t, address to, uint256 v) internal { require(t.transfer(to, v), "transfer failed"); }
    function safeApprove(IERC20 t, address s, uint256 v) internal { require(t.approve(s, v), "approve failed"); }
}

contract ReturnControls {
    using SafeERC20 for IERC20;
    IERC20 public token;
    mapping(address => uint256) public balance;
    address payable public treasury;

    function _transfer(address to, uint256 v) internal { balance[to] += v; }
    function transfer(address to, uint256 v) public returns (bool) { _transfer(to, v); return true; }

    // ---- harmless: the result is checked, or failure reverts
    function harmless_requireTransfer(uint256 v) external { require(token.transfer(msg.sender, v), "failed"); }
    function harmless_requireTransferFrom(uint256 v) external { require(token.transferFrom(msg.sender, address(this), v)); }
    function harmless_boolChecked(uint256 v) external { bool ok = token.approve(msg.sender, v); require(ok, "approve"); }
    function harmless_ifNotRevert(uint256 v) external { if (!token.transfer(msg.sender, v)) revert("failed"); }
    function harmless_returned(uint256 v) external returns (bool) { return token.transfer(msg.sender, v); }
    function harmless_etherTransfer(uint256 v) external { payable(msg.sender).transfer(v); }
    function harmless_etherTreasury(uint256 v) external { treasury.transfer(v); }
    function harmless_safeTransfer(uint256 v) external { token.safeTransfer(msg.sender, v); }
    function harmless_safeApprove(uint256 v) external { token.safeApprove(msg.sender, v); }
    function harmless_internalTransfer(uint256 v) external { _transfer(msg.sender, v); }
    function harmless_thisTransfer(uint256 v) external { this.transfer(msg.sender, v); }
    function harmless_assertTransfer(uint256 v) external { assert(token.transfer(msg.sender, v)); }
    function harmless_callChecked(uint256 v) external { (bool ok, ) = msg.sender.call{value: v}(""); require(ok, "call"); }

    // ---- vulnerable: the returned boolean is thrown away
    function vulnerable_transfer(uint256 v) external { balance[msg.sender] -= v; token.transfer(msg.sender, v); }
    function vulnerable_transferFrom(uint256 v) external { token.transferFrom(msg.sender, address(this), v); balance[msg.sender] += v; }
    function vulnerable_approve(address spender, uint256 v) external { token.approve(spender, v); }
    function vulnerable_castTransfer(address t, uint256 v) external { IERC20(t).transfer(msg.sender, v); }
    function vulnerable_inLoop(address[] calldata to, uint256 v) external { for (uint256 i = 0; i < to.length; i++) { token.transfer(to[i], v); } }
    function vulnerable_send(uint256 v) external { payable(msg.sender).send(v); }
    function vulnerable_lowLevel(uint256 v) external { msg.sender.call{value: v}(""); }
}
