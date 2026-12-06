// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./openzeppelin-solidity/contracts/token/ERC20/ERC20.sol";

/// @dev Minimal TokenisableRange interface: signatures match GeVault usage.
///      Never exercised in the proof (GeVault.ticks is empty).
interface TokenisableRange {
    function TOKEN0() external view returns (ERC20, uint8);
    function TOKEN1() external view returns (ERC20, uint8);
    function lowerTick() external view returns (int24);
    function upperTick() external view returns (int24);
    function getTokenAmounts(uint256 bal) external view returns (uint256, uint256);
    function getTokenAmountsExcludingFees(uint256 bal) external view returns (uint256, uint256);
    function deposit(uint256 amount0, uint256 amount1) external returns (uint256);
    function withdraw(uint256 a, uint256 b, uint256 c) external returns (uint256, uint256);
    function balanceOf(address account) external view returns (uint256);
    function latestAnswer() external view returns (uint256);
}

/// @dev Minimal RangeManager stub (declared-only in GeVault).
contract RangeManager {
}
