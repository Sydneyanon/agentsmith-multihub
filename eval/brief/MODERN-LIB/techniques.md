# MODERN-LIB techniques: how modern exploits work and how to catch them (2023–2025)

This is the teaching part of MODERN-LIB. Each section covers one technique class:
- **How it works**: the mechanism in a few lines.
- **Look for**: concrete code patterns to search for, mostly greppable.
- **Catch it with**: the invariant or fuzz property that fails on the bug. Each is written so it can be turned into a Foundry
  invariant test or a Medusa/Echidna property.
- **Entries**: ids in `manifest.json`. Each entry has the incident mechanism, the root-cause location and, for 97 of 99, a
  DeFiHackLabs Foundry PoC.

Study window: incidents dated 2023-01-01 to 2025-12-31 only (TSK decision 29). Nothing dated 2026 or later was read or used.

A note on running the PoCs. They fork mainnets through an RPC, and this task did not run any of them: no live fork was used. To
learn from a PoC, read its attack function next to the mechanism text here.

---

## Cross-cutting checks to run on every target

These seven questions find most of the 99 incidents below. Ask them before any class-specific work.

1. **Which value can anyone move inside one transaction?** Examples: `balanceOf(this)`, pool reserves, `slot0`, `get_virtual_price`,
   `totalAssets()`, an exchange rate, a fee-growth counter or a reward index. Then ask what else reads that value: prices, shares,
   health checks, payouts.
2. **Who can call this, and is the check right?** Look for public functions with an underscore name or an internal-looking name,
   initializers, setters for forwarders, roots or oracles, and inverted conditions (`!= a || != b`).
3. **Which addresses come from the caller?** Look for pools, pairs, markets, routers, swap targets, factories, "lenders" and callback
   senders. Every such address must be bound to a registry or factory, or it is attacker code.
4. **What does this contract hold approval for?** If it holds users' approvals or delegated credit, any user-steered call is theft.
5. **Where is the external call, and what state is still stale at that moment?** Check ETH sends, ERC721/1155/777 hooks, refunds,
   flash-loan and swap callbacks, and token transfers of arbitrary tokens.
6. **What happens at the extremes?** Try an empty market, `totalSupply == 1`, a tiny balance, an index of 1e30, `uint128`
   truncation, `from == to`, a duplicate array element, and an amount equal to type(uint).max.
7. **Does every path that reduces collateral or pays out end with the solvency or health check?** Include emergency paths,
   donations, batch "cook"-style actions and default branches.

A generic Foundry invariant harness covers most classes:

```solidity
// Handler drives deposit/withdraw/borrow/repay/swap/donate/liquidate/flash with bounded fuzzed args, plus
// "attacker" actions: direct token transfers to the protocol (donations), calls with attacker-made tokens/pools.
function invariant_noFreeValue() public {           // the attacker never ends richer than its inputs + fair fees
    assertLe(handler.attackerValueOut(), handler.attackerValueIn() + handler.allowedProfit());
}
function invariant_solvent() public {               // assets >= liabilities, for the protocol and for every account
    assertGe(protocol.totalAssetsValue(), protocol.totalLiabilitiesValue());
}
```

---

## 1. Oracle and price manipulation (12 entries)

**How it works.** The protocol values collateral or shares with a price that anyone can move in the same transaction, or that a cheap
actor controls. The usual sources are:
- a spot price (AMM reserves, `slot0`, Curve `get_p`);
- a balance-based ratio (vault `totalAssets / totalSupply`, a wrapper's conversion rate);
- a short TWAP over a thin pool;
- a permissionless reporter (Tellor);
- a self-updating internal oracle (sPMM);
- a per-market oracle with the wrong configuration.

The attacker moves the price, borrows or mints at the false price, and moves it back.

**Look for.**
- `getReserves()`, `slot0()`, `get_p`, `price_oracle`, `balanceOf(address(this))` or `convertToAssets` inside any `getPrice`,
  `valueOf` or `_collateralValue`.
- Medians or averages over several manipulable spot sources (UwU). They are no safer than one.
- TWAP windows under ~30 minutes on pools you could move with a flash loan (Rodeo).
- Oracle consumers that read only `latestAnswer`, or a reporter's latest value, with no staleness, deviation or bounds check, and no
  dispute delay (BonqDAO, Moonwell).
- Internal oracles updated by the protocol's own swaps, with a fallback bound that is configured per token. Check every token has
  one (WOOFi).
- Permissionless markets whose oracle the creator chooses. Recompute `SCALE_FACTOR` from the feed and token decimals (Morpho).
- Functions anyone can call that redeploy protocol liquidity at the current price (Jimbo `shift()`, Gamma deposits).
- Collateral valued with fees that can be generated inside the transaction (Impermax V3 Uniswap V3 positions).

**Catch it with.**
- *Price independence:* for any sequence of swaps, donations and flash loans within one transaction, `oracle.getPrice(asset)`
  changes by at most a set tolerance. Fuzz with a handler that can swap any amount in each source pool and donate to each vault.
- *Round-trip:* after borrow(max) and then the price manipulation reversed, the protocol's bad debt is 0.
- *Config check:* for each market, `oracle.price() * collateralAmount` is within a tolerance of an independent reference (a
  Chainlink feed with the correct decimals). This is a unit test, not a fuzz test.

**Entries.** ml-20230428-0vix, ml-20230202-bonqdao, ml-20230711-rodeofinance, ml-20240305-woofi, ml-20240610-uwulend,
ml-20240104-gamma, ml-20241013-morphoblue, ml-20241119-polterfinance, ml-20230529-jimbo, ml-20230814-zunamiprotocol,
ml-20251104-moonwell, ml-20250426-impermaxv3.

---

## 2. Read-only reentrancy (5 entries)

**How it works.** Some protocols (Curve, Balancer) make an external call (an ETH send) in the middle of updating their own state.
A **view** read during that call, such as `get_virtual_price()` or `getPoolTokens()` with BPT `totalSupply()`, returns an
inconsistent value. The victim is a different protocol that uses that view as an oracle. The attacker reaches the victim from inside
the callback, for example to borrow or liquidate. The victim has no state of its own being re-entered, so ordinary `nonReentrant`
on the victim does not help.

**Look for.**
- Any oracle that reads Curve `get_virtual_price`, `lp_price`, `calc_withdraw_one_coin` or balances, or Balancer
  `getPoolTokens`, `getRate` or BPT supply, **without** a reentrancy probe:
  - Curve: call a non-view function that takes the pool's lock, for example `remove_liquidity(0, [0,0])` or `claim_admin_fees()`
    where available, and require that it does not revert.
  - Balancer: `VaultReentrancyLib.ensureNotInVaultContext(vault)`.
- Probe flags looked up through a registry or configuration (Conic). Check every pool's flag.
- Pools that hold native ETH (raw_call or send in `remove_liquidity`) are the reachable ones.

**Catch it with.**
- *View consistency under callback:* write a mock receiver that, in `receive()`, records the victim's oracle price. Assert that
  the price seen inside the callback equals the price after the call completes, within a tolerance. Fuzz the amounts removed.
- *Static rule:* each oracle function that reads one of these views must reach a reentrancy probe on every path.

**Entries.** ml-20230210-dforce, ml-20230116-midascapital, ml-20230405-sentiment, ml-20230612-sturdy-finance,
ml-20230721-conic-finance.

---

## 3. Reentrancy, state-changing (9 entries)

**How it works.** An external call happens before the contract's state is final, and the callee re-enters the same function, a
sibling function, or another contract that trusts the half-updated state. The modern forms are:
- **Balance-delta accounting** (Orion, Penpie). A credit is computed as balance after minus balance before around a call that the
  attacker can re-enter to deposit, so one transfer is counted twice.
- **Hook callbacks.** ERC721 `onERC721Received` and ERC1155 hooks (NFT Trader), refunds of ETH (Sumer, StarsArena, GMX), and
  fake-token transfers in permissionless pools (Clober, Orion).
- **Mid-action self-liquidation** (Arcadia). The health check runs only at the end, and liquidation can be reached during the
  action.
- **Compound-fork ordering** (Paribus). `doTransferOut` before `accountBorrows` is updated.
- **Bypassing a tracker** (GMX). The re-entrant path skips a secondary state update, such as the average short price.

**Look for.**
- `balanceOf(address(this))` before and after an external call, used as an amount (credit, reward, deposit).
- Any `call{value:}`, `safeTransfer*` of NFTs, `transfer` of a token chosen by the user, or a refund, **followed by** writes to
  balances, debt, reserves or indices.
- Permissionless creation of pools, markets or pairs that lets the attacker pick the tokens, so that the attacker controls callbacks.
- Protocol functions without `nonReentrant` that share state with a function that has it. Locks must cover every entry point that
  touches the same storage, across contracts.
- Refund-the-excess patterns (`msg.value - amount`) placed before state is consistent.

**Catch it with.**
- *Checks-effects-interactions property:* in a handler where every token is attacker-controlled, the hook re-enters a random
  protocol function. The invariants `sum(userBalances) == totalAccounted` and `totalAccounted <= realBalance` must hold after each
  call.
- *Reward conservation:* the credited reward is at most the protocol's actual reward income in that call (Penpie).
- *Health at every external call:* using an instrumented build, or a mock that checks `isHealthy(account)` in its callback,
  assert that no account is unhealthy at any external call it can observe (Arcadia).

**Entries.** ml-20230203-orion-protocol, ml-20231216-nfttrader, ml-20231007-starsarena, ml-20241210-cloberdex,
ml-20240903-penpiexyz-io, ml-20240412-sumermoney, ml-20230710-arcadiafi, ml-20230411-paribus, ml-20250709-gmx.

---

## 4. Vault share inflation, donations and empty markets (12 entries)

**How it works.** Shares are priced as `assets / supply`. When supply is tiny (a new or emptied market or vault), a donation, which
is a direct transfer to the contract, makes one share very valuable. Rounding then does the rest:
- the victim's deposit mints 0 shares (the classic first-depositor theft); or
- the attacker's redeem burns fewer shares than it should (Compound forks: Hundred, Onyx, Sonne, Midas XYZ); or
- minting rounds **up** (Raft); or
- an exchange rate rounds to **0**, so a solvency check passes for any debt (Resupply).

Aave-style forks reach the same state by growing `liquidityIndex` with flash-loan premiums paid to a near-zero supply (Radiant,
HopeLend). Also in this class: ERC4626 overrides that leave one entry point (`mint`) unguarded (Meta Pool), and misconfigured
share-price inputs (yUSDT).

**Look for.**
- `exchangeRate`, `convertToShares` or `pricePerShare` computed from `balanceOf(address(this))` instead of internal accounting.
- No virtual shares or offset (OpenZeppelin `_decimalsOffset`), no dead shares minted at creation, no minimum-liquidity rule.
- New market listing and collateral-factor setting that are not atomic with seeding a non-trivial supply. Look at proposal ordering
  and permissionless `execute` (Sonne).
- Rounding direction. Mint and borrow-share computations must round **against** the user: mint shares down, take assets up, burn
  shares up on withdraw. Look for `mulDivUp` or `divUp` on mint and plain division on redeem.
- Index maths with `rayDiv` or `rayMul` on a reserve whose supply can approach 0. Flash-loan premiums that accrue to the supply
  index.
- Any `1eX / price` or `price / 1eX` that can round to 0 and is then used as a multiplier in a health check (Resupply).
- ERC4626 overrides: all four of `deposit`, `mint`, `withdraw` and `redeem` must pull or push the same assets (Meta Pool).
- Hard-coded addresses in vault constructors (yUSDT). Verify each one.

**Catch it with.**
- *Round-trip no-profit:* for any `x`, `redeem(deposit(x)) <= x`, and `withdraw(previewWithdraw)` burns at least
  `previewWithdraw` shares, including after any donation and when supply is 1 wei.
- *First-depositor:* after the attacker deposits 1 wei and donates D, a victim's deposit of V mints more than 0 shares, and the
  victim loses at most V/1000 on immediate withdraw.
- *Share price bounded:* `pricePerShare` after one transaction is at most k × `pricePerShare` before it. Fuzz donations and flash
  loans.
- *Exchange-rate non-zero:* in every reachable state, a collateral position with a non-zero amount has a non-zero value
  (Resupply).
- *Index sanity:* `liquidityIndex` growth per block is at most the maximum borrow rate plus the flash premium divided by a minimum
  supply.

**Entries.** ml-20230415-hundredfinance, ml-20231110-raft-fi, ml-20231013-wiselending, ml-20250227-venus-zksync,
ml-20240514-sonne-finance, ml-20240102-radiantcapital, ml-20231101-onyxprotocol, ml-20231018-hopelend,
ml-20230617-midascapitalxyz, ml-20250626-resupplyfi, ml-20250617-metapool, ml-20230413-yearnfinance.

---

## 5. Precision loss, rounding and unsafe arithmetic (6 entries)

**How it works.** Each step loses a little to rounding, and the attacker repeats the step or drives the state to an extreme where the
loss is large. The cases here are:
- debt share accounting (`elastic` and `base`) pushed to near zero (Abracadabra);
- scaling factors rounded down at tiny balances, compounded over many swaps in one `batchSwap` (Balancer 2023 and 2025);
- solver arithmetic that truncates at extreme imbalance (yETH);
- narrowing casts (Alkimiya `uint128(shares)`);
- pre-0.8 overflow on a summed user array (Poolz).

**Look for.**
- Rebase or share pairs (`elastic`, `base`), functions that "repay for all" or donate, and any path that can make
  `total.elastic == 0` while `total.base > 0` or the reverse.
- `mulDown` or `divDown` on balances that feed an invariant (D, K) or a share price. Ask whether the rounding favours the pool on
  **every** swap kind (given-in and given-out).
- Batching primitives (`batchSwap`, `multicall`, loops) that let one transaction repeat a lossy step thousands of times.
- `uintN(x)` casts without SafeCast. `unchecked { }` blocks with subtraction. Any `pragma <0.8` code that sums user input.
- Iterative solvers (Newton steps) in Vyper or Solidity with unsafe maths. Test them at extreme weights and imbalances.

**Catch it with.**
- *Invariant monotonicity:* a swap of any amount and kind never decreases the pool invariant per LP share
  (`D / totalSupply` must not fall). Fuzz sequences of 1–500 tiny swaps in one call.
- *Debt conservation:* `toElastic(toBase(x)) <= x` for borrows, `>= x` for repays, and `total.base == 0 ⇔ total.elastic == 0`.
- *Cast safety:* differential test where the same input runs through the cast and through SafeCast; any difference is a bug.
- *Sum safety:* for array inputs, assert that `sum(inputs)` equals the amount actually transferred in.

**Entries.** ml-20240130-mimspell, ml-20230827-balancer, ml-20251103-balancerv2, ml-20251201-yeth, ml-20250328-alkimiya-io,
ml-20230315-poolz.

---

## 6. AMM and concentrated-liquidity maths, and pool initialisation (5 entries)

**How it works.** The pool's swap maths breaks its own invariant. Examples:
- a fork that changes fee scaling on one side of the K check only (Swapos, LinkDAO);
- a concentrated-liquidity swap that ends a hair past a tick boundary without recording the crossing, so liquidity is counted twice
  (KyberSwap);
- an unchecked fee multiplier that underflows (Velocore).

Pool initialisation is also attackable. A protocol that adds liquidity to a pool someone else created inherits that pool's initial
price (Four.meme).

**Look for.**
- UniswapV2 forks: compare the constants in `balanceXAdjusted = balanceX * A - amountIn * B` with the `reserve0 * reserve1 * C` side.
  Check that `C == A**2`.
- CLMM forks: in `computeSwapStep` and tick crossing, does every path that reaches `sqrtPriceNext == sqrtPriceTarget` cross the tick?
  Are price comparisons (`<`, `<=`) consistent with rounding in `getNextSqrtPrice`?
- Fee logic in `unchecked` blocks; fees that grow with activity within a block.
- Migrations or launches that add liquidity to an existing pool (`createPool` may already have happened). Check `slot0.sqrtPriceX96`
  against an expected price before adding.

**Catch it with.**
- *K invariant:* after every swap, `reserve0 * reserve1 >= k_before` (fee-adjusted, at the same scale). Fuzz amounts down to 1 wei
  and up to the reserves.
- *Liquidity conservation across ticks:* the pool's active liquidity equals the sum of the `liquidityNet` values of all
  initialised ticks crossed from the minimum tick. Fuzz swaps that end exactly at, 1 wei before, and 1 wei after tick boundaries.
- *Round trip:* swapping x in and then all the output back yields at most x.
- *Fee bound:* `0 <= fee <= 1` in every reachable state.
- *Initialisation guard:* the migration reverts if the pool's price deviates from the curve's final price by more than a tolerance.

**Entries.** ml-20250211-fourmeme, ml-20231122-kyberswap, ml-20230416-swapos-v2, ml-20231115-linkdao, ml-20240601-velocore.

---

## 7. Bridges and cross-chain routers (6 entries)

**How it works.** Bridges and bridge aggregators fail in three recurring ways:
- **Message or withdrawal authorisation** that can be satisfied by nothing: a vote threshold of 0 after an incomplete upgrade
  (Ronin 2024), or owner-only withdrawal where anyone can become owner by listing a token (XBridge).
- **User-supplied call data** executed by a contract that holds users' unlimited approvals: Socket, LI.FI and Ferrum FiberRouter.
  New facets and routes are the usual entry point.
- **Pool-balance pricing** inside the bridge's liquidity pools (Allbridge).

**Look for.**
- Thresholds read from storage: `minimumVoteWeight`, `threshold` or `quorum`. Can any of them be 0 after deployment or upgrade?
  Are all versioned initializers (`initializeV2`, `initializeV3`, ...) actually run in the upgrade script?
- Withdraw or release functions guarded by a role that a permissionless function can grant.
- Any `call(swapData)` or `LibSwap.swap` path. Is `callTo` whitelisted, and is `callTo != token` enforced? Is the selector
  restricted (no `transferFrom`)?
- Diffs of newly added facets or routes against older ones. The validation that the old ones have is often missing.

**Catch it with.**
- *No release without proof:* for every reachable state, `withdraw` or `release` with an empty or invalid signature set reverts.
  Include a fuzz case for the state right after each upgrade step.
- *Approval safety:* a handler holds approvals from victim accounts. For any fuzzed calldata through the router, victims' balances
  do not decrease unless they are the caller.
- *Upgrade test:* fork the pre-upgrade state, run the real upgrade script, and assert that every threshold and role is unchanged or
  explicitly set.

**Entries.** ml-20240424-xbridge, ml-20230402-allbridge, ml-20240806-ronin-bridge-mainchaingateway-upgrade,
ml-20240716-lifiprotocol, ml-20240112-socketgateway, ml-20231128-fiberrouter.

---

## 8. Signatures, permits, EIP-712 and meta-transactions (7 entries)

**How it works.** The contract accepts proof of authority that is not what it seems:
- a signature reused because the used-flag is never written (AzukiDAO) or is keyed on malleable bytes (TCH);
- a `permit()` that "succeeds" on a token with no permit, through a fallback (Anyswap with WETH);
- ERC-2771 sender spoofing through Multicall delegatecall (TIME), or through a forwarder setter anyone can call (Crosswise);
- ERC-6492 "deploy before verify" calls that run attacker calldata from a router that holds funds (Odos);
- multisig transactions with `operation = DELEGATECALL` that rewrite the proxy slot (Bybit).

**Look for.**
- `ecrecover` without a check that `s` is in the lower half and `v` is 27 or 28, or replay protection keyed on `keccak256(signature)`.
  Use nonces or a used-digest mapping, and check that the mapping is actually **written**.
- Digests missing chainId, the verifying contract, a nonce or a deadline. Domain separators cached at deploy time and not rebuilt
  after a chain fork.
- `IERC20Permit(token).permit(...)` followed by `transferFrom` with no allowance check. The token may not implement permit.
- `ERC2771Context` combined with `Multicall`, or any delegatecall batch. A public `setTrustedForwarder`. `_msgSender()` used in one
  place and `msg.sender` in another.
- ERC-6492 or "counterfactual" signature helpers that make external calls from the main contract.
- Multisig or module code paths with `Enum.Operation.DelegateCall` to non-allowlisted targets.

**Catch it with.**
- *Single use:* `claim(sig)` succeeds at most once for any signed payload, including for every malleable variant (flip `s` to
  `n - s`, flip `v`, encode as 64-byte EIP-2098).
- *Binding:* changing any field of the signed struct, the chain id or the verifying contract makes verification fail.
- *Sender integrity:* for any calldata suffix the attacker appends, `_msgSender()` equals the true signer of the forwarder request
  for every sub-call of a batch.
- *Permit truthfulness:* after `permit` returns, `allowance(owner, spender) == value`. Otherwise revert.
- *No asset movement during signature checks:* balances and allowances of the verifying contract are unchanged across
  `isValidSignature` or 6492 processing.

**Entries.** ml-20231206-time, ml-20230703-azukidao, ml-20240516-tch, ml-20250123-odos, ml-20250506-crosswise,
ml-20250729-anyswapwethpermit, ml-20250221-bybit.

---

## 9. Arbitrary external calls and approval draining (6 entries)

**How it works.** A router, aggregator, "chamber" or helper makes a call whose target and data come from the user, while users have
given that contract standing approvals. The attacker's call is `token.transferFrom(victim, attacker, amount)` executed by the
approved contract. Variants:
- the contract's own leftover balance is spent (Aave periphery adapter);
- an approval granted by the protocol itself is left behind after an exit path (Hedgey).

**Look for.**
- `target.call(data)`, `functionCall`, `Address.functionCallWithValue` and `delegatecall` where `target` or `data` derive from
  calldata.
- New implementation functions, especially with unknown selectors in unverified code (Maestro, Unizen).
- Batch executors with a generic CALL action (Seneca `performOperations`).
- `approve`/`safeIncreaseAllowance` to another contract that is not reset in **every** exit path (cancel, refund, emergency).

**Catch it with.**
- *Victim isolation:* in a handler where several victims approve the contract for the maximum, any fuzzed call by a non-victim leaves
  every victim's balance unchanged.
- *Selector deny-list property:* no reachable call from the contract has selector `transferFrom` or `transfer`, or a token as target,
  unless the amount equals what the caller provided in this transaction.
- *Allowance hygiene:* after any complete user flow, `allowance(protocol, x) == 0` for every external x.

**Entries.** ml-20230217-dexible, ml-20231024-maestrorouter2, ml-20240228-seneca, ml-20240309-unizenio, ml-20240828-aave,
ml-20240419-hedgeyfinance.

---

## 10. Callback trust and unvalidated addresses (8 entries)

**How it works.** The contract receives an address from the user, such as a pool, pair, market, flash lender or silo, and then
**trusts** what that address does:
- it trusts the amounts the address returns (Transit);
- it trusts callbacks from it (SushiSwap RP2 `uniswapV3SwapCallback`, Prisma `onFlashLoan`, Uniswap v4 hooks in Cork);
- it acts on behalf of users who delegated to the contract (Exactly, Silo, Biswap migrator).

Lock-and-settle designs that check only **global** balances at the end can be satisfied by moving value between the attacker's own
sub-accounts (Predy).

**Look for.**
- Every callback (`uniswapV3SwapCallback`, `pancakeV3SwapCallback`, `onFlashLoan`, `receiveFlashLoan`, `executeOperation`, v4
  `beforeSwap`/`afterSwap`/`unlockCallback`). Does it check `msg.sender` against a factory-computed address or `poolManager`,
  **and** `initiator == address(this)`?
- Parameters typed `address pool`, `IMarket market`, `address pair`, `address lender` or `address[] pools`. Are they checked against
  a registry or factory?
- Values returned by user-supplied contracts (`amount0`, `amount1` from `swap`, `getReserves`) used to compute payouts.
- Settlement checks: are deltas tracked per pair, account or currency, or only as the contract's total balance?

**Catch it with.**
- *Fake-counterparty fuzzing:* every address parameter is fuzzed over {real, attacker contract that returns arbitrary values,
  attacker contract that re-enters}. Invariant: protocol and victim balances never decrease.
- *Callback auth:* direct calls to every callback from an arbitrary sender revert.
- *Scoped settlement:* after any locked operation, each pair's or account's accounted assets equal its real share. Fuzz
  take/supply sequences across two pairs owned by the attacker.

**Entries.** ml-20230409-sushiswap, ml-20250625-silofinance, ml-20231220-transitfinance, ml-20240514-predyfinance,
ml-20240329-prismafi, ml-20230818-exactlyprotocol, ml-20230630-biswap, ml-20250528-corkprotocol.

---

## 11. Access control and initializer slips (5 entries)

**How it works.** A privileged action is reachable by anyone. Examples:
- a public function with an internal-looking name (LeetSwap `_transferFeesSupportingTaxTokens`);
- a public `burn(from, amount)` (SafeMoon) or an unguarded collateral `mint()` (Shezmu);
- an inverted check (`!= a || != b` is always true; SuperRare);
- an initializer that can be called again after an upgrade (Pike). Related: Ronin (class 7) and Telcoin (class 15).

**Look for.**
- `public` or `external` functions whose names start with `_`, and `burn(address`, `mint(` or `set*Root`, `set*Oracle`,
  `set*Forwarder`, `upgradeTo*` without a modifier.
- Conditions with `!=` joined by `||` in a `require` (De Morgan errors).
- `initializer` functions on implementations and proxies: can they be called on the implementation? Can they be called again after
  an upgrade changes the layout? Is `_disableInitializers()` in the constructor?
- Collateral tokens and other external dependencies: who can mint them?

**Catch it with.**
- *Stranger test:* for every state-changing external function, a call from a fresh address either reverts or changes only that
  address's own state. This is cheap to generate for all functions.
- *Re-init:* `initialize` reverts on the second call and on the implementation contract, before and after running each upgrade.
- *Supply control:* `totalSupply` of every collateral token changes only through calls from its documented minters.

**Entries.** ml-20240430-pikefinance, ml-20230328-safemoon-hack, ml-20230801-leetswap, ml-20240920-shezmu,
ml-20250728-superrare.

---

## 12. Solvency, health-factor and liquidation logic (4 entries)

**How it works.** A path that lowers collateral or raises debt skips the solvency check:
- a donation function (Euler `donateToReserves`);
- an emergency withdraw (Platypus);
- a batch-action executor whose default branch resets the "needs solvency check" flag (Abracadabra `cook`);
- a payout that never marks its tranche closed (Hegic).

Euler adds a liquidation discount that grows with insolvency. That rewards an attacker who makes their own account deeply insolvent
and then liquidates it from a second address.

**Look for.**
- List every function that changes collateral or debt. Each must end in `checkLiquidity`, `isSolvent` or the equivalent, including
  `emergency*`, `donate*`, `migrate*`, `repayFor*` and batch default branches.
- Status structs that are assigned (`status = f(...)`) rather than merged (`status.flag = status.flag || ...`).
- Liquidation incentives that are a function of how insolvent the account is. Self-liquidation must not be profitable.
- Withdraw-by-id functions: is the id's state checked and updated in the same call?

**Catch it with.**
- *Account health after every action:* in a stateful fuzz over all user functions, every account is healthy after each call, or
  the call reverted. This is the single most valuable invariant for lending code.
- *No profitable self-liquidation:* the attacker controls both borrower and liquidator; assert that their combined value does not
  increase.
- *Idempotent payouts:* calling withdraw or claim twice with the same id pays at most once.

**Entries.** ml-20230313-eulerfinance, ml-20251004-mimspell3, ml-20230217-platypusdefi, ml-20250223-hegicoptions.

---

## 13. Governance (2 entries; thin)

**How it works.** Governance approves something other than what executes, or approves with too few votes:
- **Metamorphic proposals** (Tornado Cash 2023). The proposal address is approved, then its code is replaced through
  selfdestruct + CREATE2 redeploy of the deployer + CREATE.
- **Relative-majority election with no quorum** (Curio, DSChief style). A small stake elects a malicious spell that holds mint
  rights.

Flash-loan voting (votes counted at the current block) belongs here too. It has no 2023–2025 incident entry in this library.

**Look for.**
- `delegatecall` or `call` to a proposal address without recording and rechecking `extcodehash` at proposal time.
- Voting power read at `block.number`, or from `balanceOf`, instead of a snapshot taken before the proposal.
- No quorum relative to total supply. An executed spell that holds mint or owner rights.
- Timelocks that let anyone `execute` once ready. Check what happens if steps are executed out of order (see Sonne, class 4).

**Catch it with.**
- *Code binding:* `extcodehash(proposal)` at execution equals its value at creation. Test with a metamorphic proposal mock.
- *Snapshot voting:* tokens acquired after the proposal's snapshot block (including through a flash loan) add 0 votes.
- *Quorum:* a proposal with votes below the quorum fraction of total supply cannot execute.

**Entries.** ml-20240323-cgt, ml-20230520-tornado-cash-governance-takeover.

---

## 14. Compiler and low-level language bugs (2 entries)

**How it works.** The source says one thing and the bytecode does another:
- Vyper 0.2.15, 0.2.16 and 0.3.0 gave each function its own `@nonreentrant` lock slot, so cross-function locks did not work.
  Curve pools were drained through remove_liquidity → ETH callback → add_liquidity.
- Hand-written Yul calldata parsing without bounds checks let a crafted length underflow an offset and spoof appended fields
  (1inch Fusion v1).

**Look for.**
- The compiler version and its known-bug list (the Solidity `bugs_by_version.json`; Vyper security advisories), especially for
  locks, storage layout, `via-ir` and transient storage.
- `assembly { calldatacopy | calldataload | add(offset, len) }` with lengths taken from calldata. Every length needs
  `require(offset + len <= calldatasize())`.
- Deprecated contracts that still hold approvals (Fusion v1 was deprecated and still exploitable).

**Catch it with.**
- *Differential decoding:* a fuzzer feeds the same order or interaction through the Yul decoder and through `abi.decode` on the
  equivalent struct; outputs must match or both revert.
- *Lock test on bytecode:* compile with the exact production compiler and assert that cross-function reentry into every
  `@nonreentrant` function with the same key reverts.

**Entries.** ml-20230730-curve, ml-20250305-1inch-fusionv1-settlement.

---

## 15. Storage collisions, proxies and transient storage (3 entries)

**How it works.**
- **Upgrade layout drift.** The new implementation reorders or inserts state variables. Old values are read as other variables:
  share conversion factors (EFVault), or Initializable flags, which lets the contract be initialised again (Telcoin; also Pike in
  class 11).
- **Transient storage reuse.** EIP-1153 `tstore` slots are shared across the whole transaction. SIR used slot 1 to authenticate
  a swap callback and later wrote a user-influenced amount into the same slot. The attacker mined a contract address equal to that
  amount and called the callback directly.

**Look for.**
- Upgrades with no `forge inspect <C> storageLayout` diff (or OpenZeppelin upgrades-core validation) in CI. Inherited contracts
  without `__gap` or ERC-7201 namespaces. Proxies with their own state outside EIP-1967 slots.
- `tstore`/`tload` with literal slot numbers, the same slot used for two purposes, or transient values that persist across
  calls within the same transaction (missing a clear on exit).
- Authentication by comparing `msg.sender` with any value that a user can influence.

**Catch it with.**
- *Layout diff:* CI fails on any change to existing slots or offsets.
- *Upgrade replay:* fork the pre-upgrade state, upgrade, and assert that every getter (including `owner`, `initialized` and share
  maths) returns the same value as before for a sample of accounts.
- *Transient isolation:* in a test that runs two different flows in one transaction (through a multicall harness), the callback auth
  value after flow B differs from any address the attacker can deploy. Simplest form: callback auth must compare against an
  address, never against a slot that also stores amounts.

**Entries.** ml-20231225-telcoin, ml-20230224-efvault, ml-20250330-leveragesir.

---

## 16. Reward and epoch accounting (2 entries)

**How it works.**
- A batch claim with duplicate ids pays several times (Level `claimMultiple`).
- A stale epoch counter lets `stake` and `unstake` trigger many catch-up rebases. A flash-borrowed stake captures each rebase's
  distribution (FloorDAO).

Penpie (class 3) is the reentrancy form of the same reward theft.

**Look for.** Arrays of epochs or ids without a uniqueness check or a mark-before-read. `rebase()` or `distribute()` called from
`stake` or `unstake` that can run more than once per call or per block. Rewards credited to balances that exist only within the
transaction.

**Catch it with.** *Reward conservation:* the total paid out is at most the total funded, for any sequence. *Flash-neutral:*
stake(x) followed by unstake(x) in one transaction earns 0.

**Entries.** ml-20230502-level, ml-20230905-floordao.

---

## 17. Token mechanics: self-transfer, reflection and rebasing (3 entries)

**How it works.** The token's own balance logic is wrong, or it changes balances without transfers:
- `_transfer` with cached balances doubles the balance when `from == to` (SSS);
- reflection `deliver()` raises a pair's balance above its reserves, and `skim` collects the excess (BEVO);
- a rebasing/non-rebasing migration recomputes a balance from the wrong basis when an address later gains code (Sperax USDs).

**Look for.** Cached `fromBalance` and `toBalance` written back separately. `deliver`, `reflect` and `_rOwned`/`_tOwned` tokens
paired with AMMs. `isContract`-based mode switches. Burn or "tax" paths that act on the pair's balance.

**Catch it with.** *Conservation:* `sum(balances) == totalSupply` after any transfer, including `from == to` and zero-amount
transfers. *Pair safety:* no token function other than transfers into the pair raises `balanceOf(pair)` above
`reserve + amountIn`. *Migration:* changing an account's mode preserves `balanceOf(account)`.

**Entries.** ml-20230203-spherax-usds, ml-20240321-sss, ml-20230130-bevo.

---

## 18. Slippage and sandwiching of protocol-made swaps (2 entries)

**How it works.** The protocol swaps on its own behalf (liquidation, rebalance, deposit routing) with `amountOutMinimum = 0`, or a
minimum derived from the same pool. The attacker sandwiches the swap, or makes the pool thin first.

**Look for.** `amountOutMin: 0`, minimums computed from `getAmountsOut` or `quoter` on the same pool, and swaps anyone can trigger
(keepers, public `harvest` or `rebalance`).

**Catch it with.** *Oracle-bounded execution:* every protocol swap's realised price is within a tolerance of an independent oracle.
Fuzz the pool's state before the call.

**Entries.** ml-20231106-thestandard-io, ml-20251110-drlvaultv3.

---

## 19. Account abstraction (ERC-4337): no entries (gap); checks to apply anyway

No ERC-4337 incident or finding passed this library's checks. The best public source found was the Code4rena 2023-01 Biconomy
contest, and it was dropped because its findings repository falls in the reserved blind half (README, "Sealed and reservation
checks"). The checks below are general ERC-4337 knowledge and are not tied to any entry.
- `validateUserOp`, and every function meant for the EntryPoint, must check `msg.sender == entryPoint`, and the entryPoint must
  be immutable or owner-set. It must not be a parameter in a counterfactual factory whose salt omits it: an attacker can deploy
  the user's address first with their own entryPoint.
- The signature must cover `userOpHash`, which includes the chainId and the EntryPoint address. Paymaster signatures must cover
  chainId, the paymaster address, a nonce or the sender's nonce, and validity windows. Otherwise they can be replayed by a sender
  that ignores nonces (a malicious account implementation).
- ERC-1271 or contract-signature branches must check that the recovered "signer" contract is an owner. It must not be taken from
  the signature bytes.
- Smart-account implementations must disable initializers and must not allow `delegatecall` from the implementation itself (the
  selfdestruct-on-implementation risk on chains where selfdestruct still clears code).
- Invariants: (a) a userOp verified on chain A fails on chain B; (b) a paymaster-approved op executes at most once; (c) a direct call
  from a non-EntryPoint address to execute-type functions reverts; (d) the counterfactual address depends on owner **and**
  entryPoint **and** implementation.

## Where to go next

- `manifest.json` has the per-entry mechanism, root-cause location, PoC path and hash.
- The PoCs: read `src/test/<YYYY-MM>/<Name>_exp.sol` at the pinned DeFiHackLabs commit. The attack function shows the exact call
  order. These are fork tests; do not point them at a live RPC from an AgentSmith session without TSK's word.
