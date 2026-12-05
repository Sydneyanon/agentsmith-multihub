# V3Proxy — unchecked low-level `call` return value

Finding: `swapETHForExactTokens`, `swapTokensForExactETH` and `swapExactTokensForETH`
send ETH to `msg.sender` with a low-level `call` whose returned success flag is never
checked. If the transfer fails (e.g. the recipient cannot accept ETH), execution
continues as if it succeeded: the swap completes, the user's input tokens are consumed,
and the ETH is left stranded in the proxy. The proxy has no ETH-withdrawal function, so
the funds are permanently locked.

## Tests

- `test_uncheckedCallLocksEthInProxy` (PROOF): An `EthRejecter` contract (its `receive()`
  reverts) swaps tokens for ETH via `swapExactTokensForETH`. On the vulnerable file the
  final unchecked ETH-send silently fails, the swap still returns normally, and the full
  swapped ETH amount is locked in the proxy. The test asserts the proxy's ETH balance
  grew by `amountIn`. A fixed file that does not strand the ETH (e.g. re-routing it to the
  recipient or otherwise not leaving it in the proxy) makes this balance assertion fail.

- `test_normalRecipientReceivesEth` (SUPPORT): An EOA recipient that can accept ETH swaps
  tokens for ETH and receives the proceeds, leaving the proxy with a zero ETH balance.
  This passes on both versions and confirms the mock router/WETH scaffolding implements a
  correct happy path, so the proof test's failure isolates the unchecked-call bug.
