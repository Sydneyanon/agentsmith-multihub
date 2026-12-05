// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IErrors {
    error Unauthorized();
    error Reentrancy();
    error NotConfiguredToken();
    error NotLiquidatable();
    error InsufficientLiquidity();
    error WrongContract();
    error TransformNotAllowed();
    error TransformFailed();
    error CollateralFail();
    error MinLoanSize();
    error GlobalDebtLimit();
    error GlobalLendLimit();
    error DailyDebtIncreaseLimit();
    error DailyLendIncreaseLimit();
    error InvalidToken();
    error InvalidConfig();
    error CollateralFactorExceedsMax();
    error CollateralValueLimit();
    error NoSharesRepayed();
    error SlippageError();
    error NeedsRepay();
}
