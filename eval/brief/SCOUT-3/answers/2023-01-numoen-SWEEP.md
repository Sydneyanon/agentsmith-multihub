I swept all 15 in-scope files, function by function, and finished every one. I only read files: nothing was run, compiled or tested.

The notes that matter most:
- **`uniswapV3SwapCallback`** never checks who is calling it.
- **`unwrapWETH`, `sweepToken` and `refundETH`** have no access control, so anyone can take tokens or ETH left in the router or manager.
- **`Lendgine.burn`** burns whatever shares are sitting in the contract, whoever sent them.
- **`collect`** pays out without first adding the interest earned since the last update.
- **`Factory`** does not check `upperBound` and does not enforce the token order.
- **`Pair.invariant`** reverts in one case where it should return false.
- **Hard-coded init-code hashes** in the address libraries.

```json
{"anomalies": [
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "mint", "lines": [91, 93], "what": "Token0/token1 and shares are sent to `to` before the collateral callback is paid (optimistic transfer)", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "mint", "lines": [89, 89], "what": "Once borrowed liquidity is fully accrued to 0 with totalSupply > 0, minting is blocked for good and the existing shares are worth nothing", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "mint", "lines": [95, 99], "what": "Collateral check only measures the token1 balance change, which shares one balance with the pair's token1 reserves", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "burn", "lines": [108, 108], "what": "Burns every share held by the contract, so shares someone else sent in can be burned and claimed by any caller", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "burn", "lines": [116, 117], "what": "Collateral is transferred out before the repayment liquidity is minted (relies on the callback)", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "deposit", "lines": [142, 142], "what": "Check reads totalPositionSize from storage instead of the cached _totalPositionSize", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "deposit", "lines": [138, 138], "what": "The first depositor gets size 1:1 with liquidity; no minimum liquidity, so a share-inflation or rounding attack is possible", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "withdraw", "lines": [168, 168], "what": "Liquidity from size is rounded down; tiny sizes give 0 liquidity and revert, and dust is lost", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "collect", "lines": [194, 203], "what": "collect does not accrue global or position interest first, so tokensOwed can be stale", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "convertShareToLiquidity", "lines": [220, 220], "what": "Divides by totalSupply without a zero check", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "convertLiquidityToShare", "lines": [215, 215], "what": "Returns liquidity 1:1 when borrowed is 0 even if totalSupply > 0", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "convertCollateralToLiquidity", "lines": [225, 225], "what": "collateral*token1Scale is multiplied before mulDiv (overflow risk); divides by 2*upperBound with upperBound possibly 0", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "convertLiquidityToCollateral", "lines": [230, 230], "what": "Divides by token1Scale after mulDiv: a second rounding-down step", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "_accrueInterest", "lines": [252, 252], "what": "Rate*borrowed is rounded before multiplying by timeElapsed, so precision is lost and frequent accrual changes the result", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "_accrueInterest", "lines": [257, 257], "what": "Divides by totalPositionSize, which may be 0; rounding down leaves reward dust stuck", "lens": "plain"},
 {"file": "src/core/Lendgine.sol", "contract": "Lendgine", "function": "_accrueInterest", "lines": [239, 242], "what": "lastUpdate is reset when there are no borrows; the borrow-rate utilisation uses totalLiquidity, not balances", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "invariant", "lines": [59, 59], "what": "A view called 'invariant' reverts instead of returning false when scale1 > 2*upperBound", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "invariant", "lines": [56, 57], "what": "mulDiv rounds down before multiplying by the token scale: precision loss in the invariant check", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "invariant", "lines": [61, 64], "what": "scale0*1e18 and upperBound*upperBound can overflow for large values", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "mint", "lines": [77, 79], "what": "Uses tracked reserves, not balances, and there is no sync/skim; donated tokens are stuck", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "burn", "lines": [102, 106], "what": "Tokens are transferred before the invariant check and the state update (CEI order)", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "swap", "lines": [116, 136], "what": "Swap charges no fee to LPs and does not check that `to` is not a token", "lens": "plain"},
 {"file": "src/core/Pair.sol", "contract": "Pair", "function": "swap", "lines": [122, 126], "what": "Optimistic transfers happen before the balance snapshot, so the token1 balance is shared with Lendgine collateral", "lens": "plain"},
 {"file": "src/core/Factory.sol", "contract": "Factory", "function": "createLendgine", "lines": [74, 77], "what": "No validation of upperBound (zero or huge allowed)", "lens": "plain"},
 {"file": "src/core/Factory.sol", "contract": "Factory", "function": "createLendgine", "lines": [74, 76], "what": "Token order is not enforced, so the same pair can be deployed twice with the tokens swapped", "lens": "plain"},
 {"file": "src/core/Factory.sol", "contract": "Factory", "function": "createLendgine", "lines": [77, 77], "what": "'Exp' is actually token decimals; tokens are not checked to really have those decimals", "lens": "plain"},
 {"file": "src/core/ImmutableState.sol", "contract": "ImmutableState", "function": "constructor", "lines": [33, 36], "what": "Trusts msg.sender as a Factory; 18-exp underflows if the parameters are not validated", "lens": "plain"},
 {"file": "src/core/JumpRate.sol", "contract": "JumpRate", "function": "getBorrowRate", "lines": [13, 22], "what": "Hard-coded rate constants; util above 100% is not capped", "lens": "plain"},
 {"file": "src/core/libraries/Position.sol", "contract": "Position", "function": "update", "lines": [50, 64], "what": "tokensOwed is rounded down on each update, so dust is lost on every accrual", "lens": "plain"},
 {"file": "src/core/libraries/Position.sol", "contract": "Position", "function": "convertPositionToLiquidity", "lines": [95, 95], "what": "Divides by totalPositionSize without a zero check", "lens": "plain"},
 {"file": "src/core/libraries/PositionMath.sol", "contract": "PositionMath", "function": "addDelta", "lines": [14, 14], "what": "-y overflows for the int256 minimum value", "lens": "plain"},
 {"file": "src/libraries/SafeCast.sol", "contract": "SafeCast", "function": "toUint120", "lines": [9, 9], "what": "require without a reason string", "lens": "plain"},
 {"file": "src/libraries/Balance.sol", "contract": "Balance", "function": "balance", "lines": [13, 16], "what": "Selector is computed at runtime via keccak and bytes", "lens": "plain"},
 {"file": "src/periphery/SwapHelper.sol", "contract": "SwapHelper", "function": "uniswapV3SwapCallback", "lines": [38, 43], "what": "No check that msg.sender is a real V3 pool; anyone can drain tokens the router holds", "lens": "plain"},
 {"file": "src/periphery/SwapHelper.sol", "contract": "SwapHelper", "function": "swap", "lines": [73, 88], "what": "V2 swap uses spot reserves with no slippage bound inside the swap (sandwichable)", "lens": "plain"},
 {"file": "src/periphery/SwapHelper.sol", "contract": "SwapHelper", "function": "swap", "lines": [76, 78], "what": "A zero amount makes getAmountOut/getAmountIn revert (e.g. amount0 == 0)", "lens": "plain"},
 {"file": "src/periphery/SwapHelper.sol", "contract": "SwapHelper", "function": "swap", "lines": [107, 107], "what": "V3 swap uses extreme price limits: no price protection", "lens": "plain"},
 {"file": "src/periphery/UniswapV2/libraries/UniswapV2Library.sol", "contract": "UniswapV2Library", "function": "pairFor", "lines": [27, 27], "what": "Hard-coded mainnet init code hash; wrong on forks or other chains", "lens": "plain"},
 {"file": "src/periphery/libraries/LendgineAddress.sol", "contract": "LendgineAddress", "function": "", "lines": [6, 7], "what": "Init code hash is hard-coded as a decimal literal and must match the Lendgine bytecode exactly", "lens": "plain"},
 {"file": "src/periphery/Payment.sol", "contract": "Payment", "function": "unwrapWETH", "lines": [25, 33], "what": "Public with no access control: anyone can take the contract's WETH", "lens": "plain"},
 {"file": "src/periphery/Payment.sol", "contract": "Payment", "function": "sweepToken", "lines": [35, 42], "what": "Public with no access control: anyone can sweep tokens left in the contract", "lens": "plain"},
 {"file": "src/periphery/Payment.sol", "contract": "Payment", "function": "refundETH", "lines": [44, 46], "what": "Sends the whole ETH balance to any caller", "lens": "plain"},
 {"file": "src/periphery/Payment.sol", "contract": "Payment", "function": "pay", "lines": [53, 56], "what": "Uses the whole contract ETH balance, which may belong to others; leftover msg.value is not refunded", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "mintCallback", "lines": [105, 114], "what": "Swaps amount0 even when it is 0; the V2 path reverts", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "mintCallback", "lines": [120, 121], "what": "Underflow if the swap output plus amount1 exceeds collateralTotal; no lower bound on what the user gets", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "mint", "lines": [168, 168], "what": "Event emits amountIn as the collateral instead of the total collateral", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "mint", "lines": [142, 166], "what": "Payable, but extra ETH is not refunded", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "pairMintCallback", "lines": [205, 207], "what": "The totalLiquidity == 0 branch uses user-supplied minimums as the amounts", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "pairMintCallback", "lines": [216, 225], "what": "Exact-out swap of amount0 reverts when amount0 is 0", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "pairMintCallback", "lines": [235, 237], "what": "When the recipient is the router, collateral stays in the router where anyone can sweep it", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "burn", "lines": [266, 285], "what": "Returned amount and the event use total collateral, not what the user actually received", "lens": "plain"},
 {"file": "src/periphery/LendgineRouter.sol", "contract": "LendgineRouter", "function": "burn", "lines": [262, 262], "what": "A zero recipient defaults to the router itself, leaving funds exposed", "lens": "plain"},
 {"file": "src/periphery/LiquidityManager.sol", "contract": "LiquidityManager", "function": "addLiquidity", "lines": [147, 150], "what": "The first deposit uses user-chosen amounts, which sets the reserve ratio", "lens": "plain"},
 {"file": "src/periphery/LiquidityManager.sol", "contract": "LiquidityManager", "function": "addLiquidity", "lines": [175, 182], "what": "Unlike removeLiquidity, a zero recipient is not handled, so the position can be credited to address(0)", "lens": "plain"},
 {"file": "src/periphery/LiquidityManager.sol", "contract": "LiquidityManager", "function": "pairMintCallback", "lines": [104, 114], "what": "Ignores the liquidity argument and pays precomputed amounts", "lens": "plain"},
 {"file": "src/periphery/LiquidityManager.sol", "contract": "LiquidityManager", "function": "removeLiquidity", "lines": [208, 216], "what": "Withdraws before checking the caller's own position size (relies on an underflow revert)", "lens": "plain"},
 {"file": "src/periphery/LiquidityManager.sol", "contract": "LiquidityManager", "function": "removeLiquidity", "lines": [206, 206], "what": "A zero recipient sends tokens to the manager, where anyone can sweep them", "lens": "plain"},
 {"file": "src/periphery/LiquidityManager.sol", "contract": "LiquidityManager", "function": "collect", "lines": [233, 246], "what": "A zero recipient leaves collected tokens in the manager; payable for no reason", "lens": "plain"}
]}
```
