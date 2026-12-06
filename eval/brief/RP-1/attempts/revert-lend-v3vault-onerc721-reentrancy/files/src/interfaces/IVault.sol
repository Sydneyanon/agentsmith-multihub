// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";

interface IERC4626 is IERC20Metadata {
    event Deposit(address indexed sender, address indexed owner, uint256 assets, uint256 shares);
    event Withdraw(
        address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares
    );

    function asset() external view returns (address assetTokenAddress);
    function totalAssets() external view returns (uint256 totalManagedAssets);
    function convertToShares(uint256 assets) external view returns (uint256 shares);
    function convertToAssets(uint256 shares) external view returns (uint256 assets);
    function maxDeposit(address receiver) external view returns (uint256 maxAssets);
    function previewDeposit(uint256 assets) external view returns (uint256 shares);
    function deposit(uint256 assets, address receiver) external returns (uint256 shares);
    function maxMint(address receiver) external view returns (uint256 maxShares);
    function previewMint(uint256 shares) external view returns (uint256 assets);
    function mint(uint256 shares, address receiver) external returns (uint256 assets);
    function maxWithdraw(address owner) external view returns (uint256 maxAssets);
    function previewWithdraw(uint256 assets) external view returns (uint256 shares);
    function withdraw(uint256 assets, address receiver, address owner) external returns (uint256 shares);
    function maxRedeem(address owner) external view returns (uint256 maxShares);
    function previewRedeem(uint256 shares) external view returns (uint256 assets);
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets);
}

interface IVault is IERC4626 {
    struct DecreaseLiquidityAndCollectParams {
        uint256 tokenId;
        uint128 liquidity;
        uint256 amount0Min;
        uint256 amount1Min;
        uint128 feeAmount0;
        uint128 feeAmount1;
        uint256 deadline;
        address recipient;
    }

    struct LiquidateParams {
        uint256 tokenId;
        uint256 debtShares;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        bytes permitData;
    }

    function vaultInfo()
        external
        view
        returns (
            uint256 debt,
            uint256 lent,
            uint256 balance,
            uint256 available,
            uint256 reserves,
            uint256 debtExchangeRateX96,
            uint256 lendExchangeRateX96
        );

    function lendInfo(address account) external view returns (uint256 amount);

    function loanInfo(uint256 tokenId)
        external
        view
        returns (
            uint256 debt,
            uint256 fullValue,
            uint256 collateralValue,
            uint256 liquidationCost,
            uint256 liquidationValue
        );

    function ownerOf(uint256 tokenId) external view returns (address owner);

    function loanCount(address owner) external view returns (uint256);

    function loanAtIndex(address owner, uint256 index) external view returns (uint256);

    function deposit(uint256 assets, address receiver, bytes calldata permitData) external returns (uint256);

    function mint(uint256 shares, address receiver, bytes calldata permitData) external returns (uint256);

    function create(uint256 tokenId, address recipient) external;

    function createWithPermit(
        uint256 tokenId,
        address owner,
        address recipient,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function approveTransform(uint256 tokenId, address target, bool isActive) external;

    function transform(uint256 tokenId, address transformer, bytes calldata data)
        external
        returns (uint256 newTokenId);

    function borrow(uint256 tokenId, uint256 assets) external;

    function decreaseLiquidityAndCollect(DecreaseLiquidityAndCollectParams calldata params)
        external
        returns (uint256 amount0, uint256 amount1);

    function repay(uint256 tokenId, uint256 amount, bool isShare) external;

    function repay(uint256 tokenId, uint256 amount, bool isShare, bytes calldata permitData) external;

    function liquidate(LiquidateParams calldata params) external returns (uint256 amount0, uint256 amount1);
}
