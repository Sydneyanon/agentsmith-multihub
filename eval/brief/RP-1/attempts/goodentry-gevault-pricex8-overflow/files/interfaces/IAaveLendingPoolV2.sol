// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

/// @dev Minimal Aave V2 reserve data: GeVault reads only aTokenAddress.
struct ReserveData {
    address aTokenAddress;
}

interface ILendingPool {
    function getReserveData(address asset) external view returns (ReserveData memory);
    function withdraw(address asset, uint256 amount, address to) external returns (uint256);
    function deposit(address asset, uint256 amount, address onBehalfOf, uint16 referralCode) external;
}

interface ILendingPoolAddressesProvider {
    function getLendingPool() external view returns (address);
    function getPriceOracle() external view returns (address);
}

interface IPriceOracle {
    function getAssetPrice(address asset) external view returns (uint256);
}
