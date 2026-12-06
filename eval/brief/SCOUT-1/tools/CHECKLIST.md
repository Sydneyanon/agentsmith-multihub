# Technique checklist (study material, 2023-2025 incidents)

Derived from MODERN-LIB `techniques.md` (branch claude/modern-lib, commit 318068b): 99 exploited incidents dated 2023-2025
(decision 29: study material is dated up to 2025-12-31). These are cues for WHERE to look, not verdicts. A cue that matches is a
reason to read the code closely, never a finding by itself. `MAP:` names the MAP.md field that answers the cue fastest.

## First, on every project (7 questions)

1. Which value can anyone move inside one transaction (`balanceOf(this)`, reserves, `totalAssets`, an exchange rate, a reward
   index)? What reads it: prices, shares, health checks, payouts? `MAP: price, writes`
2. Who can call each state-changing function, and is the check right (underscore-named public functions, initializers, setters for
   roots/oracles/forwarders, `!= a || != b`)? `MAP: who, Privileged roles`
3. Which addresses come from the caller (pool, pair, market, router, token, target, callback sender)? Each must be bound to a
   registry or factory. `MAP: calls (target is a parameter)`
4. What does this contract hold approval or custody for? Any user-steered call can spend it. `MAP: moves`
5. Where is each external call, and what state is still stale at that moment? `MAP: calls, moves, writes`
6. What happens at the extremes: empty market, supply 1, tiny balance, `from == to`, duplicate array items, `type(uint).max`?
7. Does every path that reduces collateral or pays out end with the solvency/health check, including emergency and batch paths?

## By technique class (cues to look for in code)

**Oracle / price manipulation.** `getReserves`, `slot0`, `balanceOf(address(this))`, `convertToAssets` inside a price or value
function; `latestAnswer`/`latestRoundData` with no staleness, bounds or decimals check; short TWAPs; a price the market creator
chooses; anyone-callable functions that redeploy liquidity at the current price. `MAP: price`

**Read-only reentrancy.** A price from Curve `get_virtual_price`/balances or Balancer `getPoolTokens`/`getRate` read without a
reentrancy probe; the victim's own `nonReentrant` does not help. `MAP: price`

**Reentrancy (state-changing).** An ETH send, NFT `safeTransfer`/`safeMint` (receiver hook), ERC777/attacker-chosen token transfer or
refund FOLLOWED BY writes to balances/debt/indices; balance-after-minus-before credited around a re-enterable call; functions that
share storage but not the lock. `MAP: moves then writes; who [nonReentrant]`

**Share inflation / donations / empty markets.** Share price from `balanceOf(this)` instead of internal accounting; no virtual or
dead shares, no minimum liquidity; mint rounding up or redeem rounding down in the user's favour; ERC4626 overrides where
`deposit/mint/withdraw/redeem` do not all move the same assets. `MAP: price, moves (mint/burn)`

**Precision loss / unsafe arithmetic.** Division before multiplication; `x / price` that can round to 0 and then multiplies a
health check; `uintN(x)` narrowing casts; subtraction inside `unchecked`; `elastic/base` pairs that can reach 0 on one side; a lossy
step repeatable in a loop or batch. `MAP: unchecked, loops`

**AMM maths / pool initialisation.** Forked constant-product checks whose fee scaling differs between the two sides; adding
liquidity to a pool someone else may have created and priced; fee maths in `unchecked`. `MAP: price, unchecked`

**Bridges / routers / arbitrary calls.** `target.call(data)`, `functionCall`, `delegatecall` where target or data come from
calldata; generic CALL actions in batch executors; allowances (`approve`) not reset on every exit path; thresholds/quorums that
can be 0. `MAP: calls ({value}, delegatecall), uses`

**Signatures / permits / meta-tx.** `ecrecover` with no `s`/`v` check or replay keyed on the signature bytes; a used-digest or
nonce mapping that is never WRITTEN; digests missing chainId, contract, nonce or deadline; `permit` on a token that may not
implement it; `_msgSender()` mixed with `msg.sender`; a public trusted-forwarder setter. `MAP: uses (ecrecover), writes`

**Callback trust / unvalidated addresses.** Swap/flash-loan callbacks that do not check `msg.sender` against a factory-computed
address and `initiator == this`; parameters typed `address pool/market/pair/lender` not checked against a registry; return values
of user-supplied contracts used in payouts. `MAP: calls, who = anyone`

**Access control / initializers.** Public/external functions that mint, burn, set roots/oracles/fees or upgrade with no modifier;
`require` conditions joined with `||` on `!=`; `initialize` callable on the implementation or twice; who can mint the collateral.
`MAP: who = anyone on a state-changing function, Privileged roles`

**Solvency / liquidation.** Every function that changes collateral or debt ends in the health check; status assigned instead of
merged; self-liquidation profitable; withdraw-by-id that does not check and update the id's state in the same call.
`MAP: writes, moves`

**Governance.** Voting power from `balanceOf` or `block.number` instead of a snapshot before the proposal; no quorum against total
supply; anyone can `execute` a ready proposal; proposal targets not pinned by code hash. `MAP: who, calls`

**Storage / proxies.** Upgradeable contracts with own state outside EIP-1967 slots, no `__gap`, layout changes across versions;
`delegatecall` to a stored address; authentication against a value a user can influence. `MAP: uses (delegatecall, assembly)`

**Rewards / epochs.** Arrays of epochs or ids claimed without a uniqueness check or mark-before-read; rewards credited on balances
that exist only inside the transaction; stake/unstake repeatable per call or block. `MAP: loops, writes`

**Token mechanics.** Cached `fromBalance`/`toBalance` written back separately (self-transfer doubles); fee-on-transfer or rebasing
tokens credited by the requested amount instead of the received amount; burn/tax paths acting on a pair's balance. `MAP: moves`

**Slippage / sandwiching.** `amountOutMin: 0`; minimums computed from `getAmountsOut`/quoter on the same pool; swaps anyone can
trigger (keepers, public `harvest`/`rebalance`); no deadline. `MAP: price, who = anyone`

## Not covered here

These incidents are 2023-2025 exploits. Contest code of other years often fails in ways this list does not name: business logic
specific to the protocol, denial of service (unbounded loops over user-grown arrays: `MAP: loops ... bound reads storage`), and
missing input validation. Read the code for those directly.
