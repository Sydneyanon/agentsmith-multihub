// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IErrors {
    error Unauthorized();
    error Reentrancy();
    error NotConfigured();
    error NotReady();
    error InvalidConfig();
    error TWAPCheckFailed();
    error WrongContract();
    error InvalidToken();
    error SwapFailed();
    error SlippageError();
    error MissingSwapData();
    error SwapAmountTooLarge();
    error ExceedsMaxReward();
    error InvalidPool();
    error ChainlinkPriceError();
    error PriceDifferenceExceeded();
    error SequencerDown();
    error SequencerGracePeriodNotOver();
    error SequencerUptimeFeedInvalid();
    error CollateralFail();
    error MinLoanSize();
    error GlobalDebtLimit();
    error GlobalLendLimit();
    error DailyDebtIncreaseLimit();
    error DailyLendIncreaseLimit();
    error InsufficientLiquidity();
    error NotLiquidatable();
    error InterestNotUpdated();
    error TransformFailed();
    error TooMuchCollected();
    error InvalidDecimals();
    error Overflow();
}
