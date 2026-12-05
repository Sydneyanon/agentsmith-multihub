// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.0;

interface IErrors {
    error Unauthorized();
    error WrongContract();
    error Reentrancy();
    error TransformNotAllowed();
    error TransformFailed();
    error CollateralFail();
    error CollateralFactorExceedsMax();
    error CollateralValueLimit();
    error GlobalDebtLimit();
    error GlobalLendLimit();
    error DailyDebtIncreaseLimit();
    error DailyLendIncreaseLimit();
    error InsufficientLiquidity();
    error NotLiquidatable();
    error InvalidConfig();
    error MinLoanSize();
    error RepayExceedsDebt();
    error SlippageError();
    error DebtChanged();
}
