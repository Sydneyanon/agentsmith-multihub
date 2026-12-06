# Modern hunting checklist (v0, draft)

Status: **draft, not active anywhere.** See [README.md](README.md) for how it will be tested. The machine-readable
copy is [checklist-v0.json](checklist-v0.json); both files carry the same content.

Audience: the proof-writer agent, which reasons about a contract and writes a Foundry exploit test. Each class gives
the questions to ask, the code shapes that signal it, the invariants to encode as Foundry fuzz/invariant properties, a
minimal PoC pattern, and the traps that make a flag look like a bug when it is not.

## How to use it

- Map value flows first: every function that moves tokens or changes a balance, debt, share or price.
- For each value flow, write the invariant before reading the details; then look for the code shape that could break it.
- Prefer a stateful fuzz handler (Foundry invariant tests with targetContract/targetSelector) over a single hand-written path when the bug depends on ordering.
- A finding needs a PoC that changes balances or authority, measured against a reference that the attacker cannot move.
- Before reporting, walk the false-positive traps for the class and check the deployment, not just the source.

Lessons from real hunting (generic; no target named):

- If the code has been audited, diff the current code against the audited tag or commit first; changes made after the audit are where new bugs most often sit.
- Read the project's own lists of known or fix-pending issues as a map of fragile areas: the code next to a known issue often has a sibling bug the list does not name.
- For an AMM or pool priced from an oracle, fuzz the property 'a trader cannot end with more value than they started with at a fixed reference price', with the pool's internal price or cursor set at, and around, the reference price.
- Look closely at view or simulate functions that mirror the real ones, and at flags that are set only during a swap or callback: the two paths can disagree, and a flag can be read while stale.
- Before chasing an admin or trusted-role power, check the programme's scope for trusted-role exclusions; a bug that needs a trusted role to misbehave is usually out of scope.

Foundry building blocks:

- vm.prank / vm.startPrank to fuzz msg.sender; vm.deal and deal() to fund; vm.warp / vm.roll for time and blocks; vm.chainId for replay tests.
- vm.sign / vm.addr for signatures; vm.expectRevert for negative properties; vm.createSelectFork for fork tests at a pinned block.
- invariant_* functions with a handler contract and ghost variables to track sums the protocol does not store.
- bound() inputs to meaningful ranges (1 wei, decimals boundaries, near-max) instead of relying on raw uint256 fuzz.

## Classes

1. [Oracle and price manipulation](#1-oracle-price-manipulation)
2. [Accounting and rounding](#2-accounting-rounding)
3. [ERC4626 and share inflation](#3-erc4626-share-inflation)
4. [Reentrancy variants](#4-reentrancy)
5. [Signature and permit misuse](#5-signature-permit)
6. [Access control and initialization](#6-access-control-init)
7. [Upgradeability and storage](#7-upgradeability-storage)
8. [Cross-chain and bridge message validation](#8-cross-chain-bridge)
9. [Liquidation and edge-case economics](#9-liquidation-edge-economics)
10. [Governance](#10-governance)
11. [MEV and front-running exposure](#11-mev-frontrunning)
12. [Denial of service](#12-denial-of-service)

<a id="1-oracle-price-manipulation"></a>
## 1. Oracle and price manipulation

_Scope:_ Any value derived from a price, exchange rate or pool balance that an attacker can move inside one transaction or one block.

**Questions a hunter asks**

- Where does every price come from: a spot reserve ratio, a TWAP, an external feed, or the contract's own balance?
- Can the input be moved within one transaction (flash loan, large swap, direct token transfer) and restored before the end of it?
- Is the price read and acted on in the same transaction in which the attacker can move it?
- For external feeds: are staleness, zero/negative answers, round completeness, decimals and sequencer-down states checked?
- For TWAPs: how long is the window, how liquid is the pool, and what does it cost to hold a distorted price for the whole window?
- Does a price derived from balanceOf(address(this)) or totalAssets() let a direct donation change it?
- Is the same asset priced differently in two code paths (deposit vs withdraw, borrow vs liquidate)?
- Are min/max bounds or deviation checks against a second source in place, and what happens when they trip?

**Code shapes that signal it**

- getReserves() / slot0() / balanceOf(pair) used directly to compute a value or a collateral price.
- price = tokenA.balanceOf(pool) * 1e18 / tokenB.balanceOf(pool) style ratios.
- LP token valued as reserves * spot price instead of a fair-reserves formula.
- latestAnswer() or latestRoundData() with ignored updatedAt / answeredInRound / sign checks.
- TWAP window of a few seconds or blocks, or observation cardinality never increased.
- Exchange rate = totalAssets / totalSupply where totalAssets reads a raw token balance.
- Callbacks (flash loan, swap hook) that reach code that reads the price.

**Invariants to write as Foundry / fuzz properties**

- Price-consumer monotonicity: for any action A by a user, value_out(A) <= value_in(A) * (1 + tolerance) when valued at a reference price the attacker cannot move.
- Manipulation resistance: after an arbitrary swap of size s and its reversal in the same transaction, the attacker's net position in the protocol (borrowed, minted, withdrawn) is unchanged within fees.
- Donation neutrality: transferring tokens directly to the contract never increases any account's withdrawable value except pro rata to existing holders, and never lets the donor extract more than donated.
- Feed sanity: any accepted oracle answer is > 0, updatedAt within the heartbeat, and decimals-normalised exactly once.

**Minimal PoC sketch**

Fork or local mocks. 1) Record the attacker's balance and the oracle reading. 2) Flash-borrow (or deal()) a large amount of token X. 3) Swap X into the pool the oracle reads to skew the ratio (or transfer directly to the measured address). 4) Call the victim action that consumes the price (borrow, mint, liquidate, redeem). 5) Reverse the swap, repay. 6) assertGt(attackerValueAfter, attackerValueBefore + fees) with value measured at the un-manipulated price.

**False-positive traps (why a flag is often not a bug)**

- The price is only used for display, events or a soft limit with no value transfer behind it.
- The pool read is so deep (or the manipulation so expensive across a long TWAP) that the cost exceeds any extractable value; prove profit with numbers before calling it a bug.
- A spot read is paired with a deviation check against a robust feed that reverts on divergence.
- Staleness checks that look missing are enforced in a wrapper or adapter contract the auditor did not open.
- Donation changes the rate but every holder benefits pro rata and the donor loses the donation.

<a id="2-accounting-rounding"></a>
## 2. Accounting and rounding

_Scope:_ Bookkeeping that diverges from real balances: rounding direction, precision loss, order of operations, non-standard tokens.

**Questions a hunter asks**

- For every division, who benefits from the rounding? It should favour the protocol (round down what users receive, round up what users owe).
- Is there division before multiplication that loses precision, especially with small amounts or low-decimal tokens?
- Can a user repeat a tiny operation that rounds in their favour many times to accumulate value, or round a debt to zero?
- Does internal accounting record the requested amount or the amount actually received (fee-on-transfer, rebasing, tokens with transfer hooks)?
- Are decimals normalised consistently (6, 8, 18, 24 decimal tokens), and is scaling applied exactly once?
- Do cached totals (totalDeposits, totalDebt, rewardPerToken) stay equal to the sum of per-user records after every path, including liquidation and emergency exits?
- Are unchecked blocks, downcasts (uint256 to uint128/uint96) or signed/unsigned conversions able to wrap silently?
- Does the code assume balanceOf(this) equals the internal ledger anywhere?

**Code shapes that signal it**

- a / b * c ordering; mulDiv without an explicit rounding mode in the user-favouring direction.
- transferFrom(user, this, amount) followed by balances[user] += amount without measuring the balance delta.
- uint128(x) / uint96(x) casts without SafeCast; unchecked { } around arithmetic on user input.
- Reward accumulators updated after the user's balance changes rather than before.
- Share/asset conversion helpers that use the same rounding for both mint and burn directions.
- Hard-coded 1e18 scaling applied to tokens of other decimals.

**Invariants to write as Foundry / fuzz properties**

- Solvency: sum over users of claimable(user) <= token.balanceOf(protocol) (+ amounts legitimately deployed elsewhere) after every call sequence.
- Ledger consistency: totalX == sum over users of x[user] for every cached aggregate.
- Round-trip non-profit: deposit(a) then withdraw-all returns <= a for any a, and repeating n times never returns more than n*a total.
- Debt non-erasure: after any repay(r) with r < debt, debt' >= debt - r (never rounds to zero for free).
- Received-amount accounting: credited amount == balanceAfter - balanceBefore for every inbound transfer.

**Minimal PoC sketch**

Fuzz harness with a handler that calls deposit/withdraw/borrow/repay with bounded random amounts, including 1 wei and type(uint).max-like values. For fee-on-transfer, deploy a mock token that skims 1% and check the ledger vs balance invariant. For rounding grind: loop k times over the smallest profitable operation, then assert the attacker's total out > total in.

**False-positive traps (why a flag is often not a bug)**

- Rounding loss of 1 wei per operation is a bug only if it is extractable (repeatable for profit or causes insolvency); dust that only harms the caller is usually informational.
- Fee-on-transfer and rebasing tokens are often explicitly unsupported by an allow-list; check whether an untrusted token can actually be listed.
- Loss of precision that is bounded by gas cost per iteration (each grind step costs more gas than it earns) is not economically exploitable.
- Unchecked blocks whose bounds are guaranteed by a prior require or by loop structure.

<a id="3-erc4626-share-inflation"></a>
## 3. ERC4626 and share inflation

_Scope:_ Share-based vaults where the exchange rate is totalAssets / totalSupply and can be skewed while supply is tiny.

**Questions a hunter asks**

- What happens on the very first deposit when totalSupply == 0? Is there a virtual share/asset offset, dead shares, or a minimum deposit?
- Can totalAssets be increased without minting shares (direct transfer, reward accrual, strategy report) to inflate the share price?
- Do deposit/mint round shares down and withdraw/redeem round assets down (and the preview* functions match their action)?
- Can a victim's deposit mint zero shares without reverting?
- Can a user front-run a large harvest or loss report (sandwich the rate change)?
- Do maxDeposit/maxWithdraw and preview functions honour pauses, caps and fees as the standard requires?
- Is the vault's share token itself used as collateral or priced elsewhere using convertToAssets?

**Code shapes that signal it**

- shares = assets * totalSupply / totalAssets with no +1 / virtual offset and no dead shares on initialisation.
- totalAssets() returns asset.balanceOf(address(this)).
- deposit() does not require shares > 0.
- Harvest/report functions callable by anyone that step-change totalAssets.
- Custom ERC4626 that overrides _convertToShares with Rounding.Up on deposit or Rounding.Down on withdraw-shares.

**Invariants to write as Foundry / fuzz properties**

- No free shares: for any deposit(a) by a victim after any attacker sequence, shares minted > 0 or the call reverts.
- Fair value: convertToAssets(sharesOf(u)) summed over all users <= totalAssets().
- Rounding direction: previewDeposit(a) <= exact shares, previewMint(s) >= exact assets, previewWithdraw(a) >= exact shares, previewRedeem(s) <= exact assets.
- Attacker non-profit: an attacker who deposits, donates and later redeems never ends with more than they put in after a victim deposits.

**Minimal PoC sketch**

1) Attacker deposits 1 wei of assets and receives 1 share. 2) Attacker transfers a large amount D directly to the vault. 3) Victim deposits V < D (or V not a multiple of the rate); assert victim shares == 0 or rounded heavily. 4) Attacker redeems the single share and assertGt(attackerAssetsOut, 1 + D) by the victim's loss.

**False-positive traps (why a flag is often not a bug)**

- The vault uses virtual shares/assets (e.g. OpenZeppelin's _decimalsOffset) or burns initial dead shares; the attack cost then grows far beyond the gain.
- Deployment script seeds the vault atomically with a meaningful deposit in the same transaction as creation; confirm the deploy path, not just the contract.
- Deposits are permissioned or routed through a router with a minShares slippage check.
- Inflation that only wastes the attacker's donation with no victim loss is not a finding.

<a id="4-reentrancy"></a>
## 4. Reentrancy variants

_Scope:_ Control handed to an untrusted address before state is final: same-function, cross-function, cross-contract, read-only and token-hook reentrancy.

**Questions a hunter asks**

- Which calls hand control to an address the attacker can choose: low-level call with value, token transfers of tokens with hooks (ERC777 tokensReceived, ERC721 onERC721Received, ERC1155 onERC1155Received/BatchReceived), flash-loan callbacks, arbitrary target calls?
- Is all state that depends on the outcome written before that external call (checks-effects-interactions)?
- If a nonReentrant guard exists, does it cover every function that shares the state, including view functions other contracts rely on?
- Can a different contract in the same system be entered during the callback while the first contract's state is half-updated (cross-contract)?
- Do view functions (price, exchange rate, balance) return inconsistent values mid-operation that third parties consume (read-only reentrancy)?
- Do safeTransfer/safeMint calls sit before balance or ownership bookkeeping?

**Code shapes that signal it**

- (bool ok,) = to.call{value: x}("") before balances[msg.sender] = 0.
- _safeMint / safeTransferFrom inside a loop or before counters update.
- nonReentrant on withdraw but not on transfer/borrow that touches the same mapping.
- get_virtual_price()/exchangeRate()-style views read by an integrating protocol while the pool is mid-removal.
- Callback interfaces (onFlashLoan, uniswapV3SwapCallback, hooks) with no check of msg.sender or of the initiator.

**Invariants to write as Foundry / fuzz properties**

- Single-claim: total paid out to an address for a claim/withdraw never exceeds its recorded entitlement, even when the recipient is a contract that re-enters arbitrary public functions.
- View consistency: for every public view V, the value observed inside any callback equals V either before or after the whole operation (never an intermediate).
- Conservation: sum of internal balances == contract token balance at the end of every top-level call.

**Minimal PoC sketch**

Write an Attacker contract whose receive()/fallback() or token hook (tokensReceived, onERC721Received, onERC1155Received) re-calls the victim (same function, a sibling function, or a different contract reading the same state). Fund the attacker, call the entry point, and in the callback re-enter up to a depth limit. assertGt(attacker balance after, entitlement). For read-only: in the callback call the integrating protocol that reads the stale view and borrow/mint against it.

**False-positive traps (why a flag is often not a bug)**

- transfer()/send() 2300-gas stipends and plain ERC20s without hooks give no useful control flow (but do not assume future gas costs or token upgrades).
- The state written after the call is not read by any reachable function, so the re-entry has nothing to exploit.
- A global reentrancy lock shared across the contracts already blocks cross-function and cross-contract paths.
- Read-only reentrancy only matters if some consumer actually reads the view for value-bearing decisions; name the consumer.
- Callbacks into trusted contracts only (msg.sender checked against a fixed address).

<a id="5-signature-permit"></a>
## 5. Signature and permit misuse

_Scope:_ Off-chain authorisations verified on-chain: ECDSA, EIP-712, EIP-2612 permit, meta-transactions, ERC-1271.

**Questions a hunter asks**

- Does the signed digest bind everything that matters: chain id, verifying contract, nonce, deadline, function intent, every parameter that moves value?
- Is the nonce consumed on success, unique per signer, and impossible to reuse across functions or contracts?
- Is the domain separator cached at deployment and never rebuilt after a fork (chain id change)?
- Is ecrecover's address(0) result rejected, and are high-s / v values rejected or handled by a library?
- Can the same signature be submitted in two encodings (65 vs 64 byte compact) and is the signature itself used as a uniqueness key?
- If a call uses permit() then transferFrom, does it break when someone front-runs and consumes the permit first?
- For smart-contract wallets (ERC-1271), is isValidSignature checked and can it be replayed across wallets sharing an owner?
- Are abi.encodePacked digests built from multiple dynamic types (collision risk)?

**Code shapes that signal it**

- keccak256(abi.encodePacked(to, amount)) signed without nonce, chain id or contract address.
- Raw ecrecover with no zero-address check or s-value check.
- mapping(bytes32 sig => bool used) as the replay guard.
- DOMAIN_SEPARATOR stored as an immutable without a chain-id comparison.
- token.permit(...) followed by transferFrom with no try/catch or allowance check fallback.
- Signer stored in a mutable variable that can be zero after initialisation.

**Invariants to write as Foundry / fuzz properties**

- Single use: any (signer, payload) authorises at most one state change; a second submission of the same or a re-encoded signature reverts.
- Binding: a signature valid on (chain A, contract X) never validates on chain B or contract Y (simulate with vm.chainId and a second deployment).
- No zero signer: recovered signer != address(0) for any accepted signature.
- Permit liveness: a front-run permit with the same parameters never causes the user's intended action to fail permanently.

**Minimal PoC sketch**

Generate a key with vm.addr(pk), sign the digest with vm.sign(pk, digest). Submit once (succeeds), then: (a) resubmit; (b) flip s to n - s and v; (c) vm.chainId(other) on a fresh deployment and resubmit; (d) call another function that hashes the same struct. assert the second action does not succeed. For permit front-run: in the test, call token.permit first from a third party, then call the victim's permit-and-act path and show it reverts with no alternative path.

**False-positive traps (why a flag is often not a bug)**

- OpenZeppelin ECDSA.recover already rejects malleable s and zero address; check which library version is used.
- Nonce-based replay protection makes signature malleability harmless: the nonce, not the signature bytes, is the uniqueness key.
- Permit front-run is a griefing nuisance, not theft, if the function falls back to existing allowance; severity depends on whether funds or time-sensitive actions are blocked.
- Domain separator recomputed when block.chainid differs from the cached one (OpenZeppelin EIP712 does this).

<a id="6-access-control-init"></a>
## 6. Access control and initialization

_Scope:_ Who can call what, and whether the contract can be initialised or re-initialised by the wrong party.

**Questions a hunter asks**

- List every external/public function that changes state; which modifier guards each, and is any missing or inverted?
- Can initialize() be called by anyone, called twice, or called on the implementation directly?
- Is ownership/role assignment done in the constructor of an upgradeable contract (where it never runs for the proxy)?
- Are role admins set correctly (who grants/revokes each role), and can a lower role grant itself a higher one?
- Does any function use tx.origin for authorisation?
- Can a privileged parameter be set to a value that bricks or drains the system (fee 100%, zero address, arbitrary target) without bounds?
- Are there arbitrary-call or delegatecall entry points (multicall, execute) that inherit the contract's privileges?
- Is two-step ownership transfer used, and can pending owners be hijacked?

**Code shapes that signal it**

- function initialize(...) public without initializer modifier, or initializer without _disableInitializers() in the implementation constructor.
- Missing onlyOwner/onlyRole on setters, mint, burn, sweep, setOracle, upgradeTo.
- require(tx.origin == owner).
- _setupRole/_grantRole for DEFAULT_ADMIN_ROLE to an unexpected address; roles that are their own admin.
- Public functions that are meant to be internal (missing visibility review), external calls to user-provided targets with user-provided calldata.

**Invariants to write as Foundry / fuzz properties**

- Privilege: for every non-view function f gated by role R, a call from an address without R reverts (generate with a fuzzed msg.sender and vm.prank).
- Initialise-once: initialize() succeeds at most once on the proxy and never on the implementation.
- Role closure: no sequence of calls by an unprivileged address gives it any privileged role.
- Owner continuity: owner() is never address(0) unless renounce is an intended path.

**Minimal PoC sketch**

Deploy as in production (proxy + implementation). From an arbitrary address: call initialize() on the proxy (if left unset) or on the implementation; call each privileged setter via vm.prank(attacker); for multicall/execute paths, pass calldata that targets a privileged function on the contract itself. Assert attacker ends with ownership or moved funds.

**False-positive traps (why a flag is often not a bug)**

- The deploy script initialises atomically in the same transaction as proxy creation; an open initializer is then only a hygiene issue. Verify against the actual deployment if on-chain.
- A function that looks unprotected may only touch the caller's own state.
- Owner/admin abilities that are documented as trusted (centralisation) are usually out of scope for bounties unless the program says otherwise.
- Initialising the implementation directly is harmless unless the implementation can selfdestruct or delegatecall (post-Cancun selfdestruct no longer deletes code except in the creation transaction).

<a id="7-upgradeability-storage"></a>
## 7. Upgradeability and storage

_Scope:_ Proxies and the storage layout shared between proxy and implementation across versions.

**Questions a hunter asks**

- Which proxy pattern is used (transparent, UUPS, beacon, diamond, minimal clone) and who can upgrade?
- For UUPS: is _authorizeUpgrade protected, and does the new implementation keep the upgrade function (otherwise the proxy is bricked)?
- Does the new version preserve storage order, types and slot positions of every inherited contract? Are storage gaps or namespaced (ERC-7201) layouts used consistently?
- Do proxy admin variables live in EIP-1967 slots, or in low slots that collide with implementation storage?
- Is the implementation left uninitialised so anyone can take ownership of it, and does that matter (delegatecall or selfdestruct reachable)?
- In diamonds, can two facets share a selector or write overlapping storage structs?
- Are immutables used in the implementation where the proxy expects storage (immutables live in code, not proxy storage)?

**Code shapes that signal it**

- New state variables inserted above existing ones, or base contracts reordered in the inheritance list.
- uint256[50] __gap shrunk incorrectly when variables are added.
- Custom proxy storing admin/implementation in slot 0 or 1.
- UUPS implementation whose constructor does not call _disableInitializers().
- delegatecall to an address read from storage or calldata.

**Invariants to write as Foundry / fuzz properties**

- Layout stability: for every storage variable in version N, its slot and type in version N+1 are identical (check with forge inspect <C> storageLayout diffs, as a test).
- State survival: values written before an upgrade read back identically after upgradeTo(newImpl).
- Upgrade authority: upgradeTo / upgradeToAndCall from any unauthorised address reverts; after any upgrade the proxy can still be upgraded by the authority.

**Minimal PoC sketch**

Deploy V1 behind the proxy, write known values to every slot-bearing variable, upgrade to V2 (as the authorised admin), and assertEq each getter. For uninitialised UUPS implementation: call initialize on the implementation as an attacker, then call upgradeToAndCall on the implementation with a delegatecall payload and show what it reaches.

**False-positive traps (why a flag is often not a bug)**

- Layout changes that only append at the end (or consume gap slots correctly) are safe.
- Uninitialised implementation behind a transparent proxy with no delegatecall/selfdestruct path is not exploitable.
- A collision in a test mock or unused contract is not in the deployed system; confirm against what is deployed.

<a id="8-cross-chain-bridge"></a>
## 8. Cross-chain and bridge message validation

_Scope:_ Messages that arrive from another chain or a relayer and release value or change state.

**Questions a hunter asks**

- Who can deliver a message: is the caller checked to be the messaging endpoint, and is the source chain and source sender checked to be the trusted counterpart?
- Is each message processed exactly once (nonce, message hash marked consumed before execution)?
- What is proven: a Merkle proof against which root, signatures from which validator set, with what threshold, and can the root or set be updated by a single key?
- Can a zero/default value (empty root, zero address, unset trusted remote) make verification pass?
- Do token amounts and decimals map correctly between chains, and are mint-on-destination and lock-on-source in lockstep?
- What happens if the destination call fails: is the message retryable, refundable, or lost? Can a failing message block the queue?
- Are chain ids and domain ids distinct across deployments so messages cannot be replayed onto another chain?

**Code shapes that signal it**

- lzReceive/receiveMessage/handle without require(msg.sender == endpoint) or without a trusted-remote check on the source address.
- processed[hash] = true written after the external call that executes the payload.
- Merkle verification where an unset root (bytes32(0)) or a default leaf is accepted.
- Validator threshold computed from an attacker-influenced list, or signature list without duplicate-signer checks.
- Arbitrary target.call(payload) executed from the bridge with the bridge's token approvals.

**Invariants to write as Foundry / fuzz properties**

- Supply conservation: minted on destination <= locked on source for every asset (model both sides in one Foundry test with two contract instances).
- Exactly-once: any message id is executed at most once regardless of retries or re-orders.
- Authenticity: a message whose (source chain, source sender) is not the configured trusted pair never changes state.
- Threshold: fewer than k distinct valid validator signatures never pass verification; duplicates do not count twice.

**Minimal PoC sketch**

Deploy the receiving contract with a mock endpoint. 1) Call the handler directly from an attacker (no endpoint). 2) Call via the endpoint with a spoofed source sender or source chain. 3) Deliver the same message twice. 4) Submit a proof against an uninitialised root, or a signature set with a repeated signer. Assert unauthorised mint/release.

**False-positive traps (why a flag is often not a bug)**

- Endpoint-level checks (the messaging layer verifies source) may cover what looks missing in the app; read the endpoint's guarantees.
- A permissioned relayer set might be documented as trusted; then relayer misbehaviour is a trust assumption, not a bug.
- Stuck messages that can be retried or refunded by the user are a liveness issue, not loss of funds.

<a id="9-liquidation-edge-economics"></a>
## 9. Liquidation and edge-case economics

_Scope:_ Lending, perps and CDP logic at the boundaries: insolvent positions, tiny positions, paused or extreme market states.

**Questions a hunter asks**

- Can a position become insolvent (debt > collateral) and what happens to the shortfall: is bad debt socialised, written off, or silently left in totals?
- Is liquidation always profitable enough to happen (incentive > gas) for small positions, or do dust positions accumulate bad debt?
- Can a borrower make themselves unliquidatable (revert on receive, blocklisted token, many tiny collateral types, max-iteration limits)?
- Are health-factor checks rounded in the protocol's favour at exactly the threshold?
- When repay or liquidation is paused but interest accrues (or prices move), can users be liquidated without being able to act? Are pause semantics symmetric?
- Can a liquidator seize more collateral than the debt repaid justifies, or repay more than the debt?
- Do interest and fee accrual happen before every state read (stale index used in health check)?
- What happens at 0 and at max: zero collateral price, 100% utilisation, oracle at bounds, empty reserves?

**Code shapes that signal it**

- if (healthFactor < 1e18) vs <= at the boundary; close-factor and bonus math with mixed rounding.
- liquidate() that requires transferring collateral to the borrower or calling the borrower.
- accrueInterest() not called in a view-like path that is used for validation.
- whenNotPaused on repay/addCollateral but not on liquidate (or the reverse).
- Loops over a user's collateral list with no upper bound on its length.

**Invariants to write as Foundry / fuzz properties**

- No free borrow: after any sequence, every account with debt > 0 either has health >= 1 or is liquidatable by some call that succeeds.
- Liquidation fairness: collateral seized <= debt repaid * (1 + bonus) at the oracle price, and debt reduction == amount repaid.
- Bad-debt accounting: totalDebt == sum of user debts, and any written-off debt is reflected in a reserve or loss variable rather than vanishing.
- Pause symmetry: if a user cannot repay or top up, they cannot be liquidated in the same state.

**Minimal PoC sketch**

Open a position at max LTV, move the mock oracle price to just past the threshold (and to deep insolvency), then: try liquidation with a bounded fuzzed repay amount and check seized vs repaid; try a borrower contract that reverts on receive; pause repay and attempt liquidation; create many dust positions and show liquidation costs more gas than it pays.

**False-positive traps (why a flag is often not a bug)**

- Bad debt in a sudden crash is an economic risk handled by reserves or governance, not a code bug, unless accounting breaks.
- Off-by-one at the exact threshold matters only if value moves; equality cases with zero profit are informational.
- Dust positions may be prevented by a minimum borrow size elsewhere.
- Liquidation while paused may be a deliberate design (protect solvency); check docs before reporting.

<a id="10-governance"></a>
## 10. Governance

_Scope:_ On-chain voting, proposal execution and timelocks.

**Questions a hunter asks**

- Is voting power read at a past snapshot (block before proposal creation) or at the current balance, so a flash loan or a just-bought position can vote?
- Can tokens be transferred and re-delegated to vote twice within one proposal?
- Can a proposal be created, passed and executed in one block or without the timelock delay?
- Who can cancel, veto or bypass the timelock (guardian, emergency function), and can that role be captured?
- Are quorum and thresholds computed against total supply at the snapshot, and can supply be inflated (mint) to change them?
- Can proposal calldata or targets be changed after voting (hash not binding all fields)?
- Does the executor contract hold privileges that any passed proposal can use without further checks?

**Code shapes that signal it**

- getVotes(account) reading balanceOf(account) now instead of getPastVotes(account, snapshot).
- Proposal state machine allowing execute() when eta == 0 or when queued in the same block.
- Timelock delay settable to 0 by the same role that proposes.
- Emergency or guardian execute paths that skip the queue.
- proposalId not derived from a hash of targets, values, calldatas and description.

**Invariants to write as Foundry / fuzz properties**

- No flash voting: votes cast by an account <= its voting power at the proposal snapshot block, for any balance changes after the snapshot.
- Delay: for any proposal, executed_at >= queued_at + delay, and no state change from proposal actions occurs without passing through the timelock.
- One vote per unit: sum of votes cast on a proposal <= total voting power at the snapshot.

**Minimal PoC sketch**

Flash-borrow (or deal()) governance tokens in the same block as voting or proposing; delegate to self; cast a vote; return tokens; show the vote counted. For timelock bypass: create, vote (vm.roll past voting), and call execute without queuing or with warp shorter than delay; assert the target state changed.

**False-positive traps (why a flag is often not a bug)**

- Checkpointed votes (ERC20Votes/getPastVotes) already defeat flash-loan voting; the same-block delegation still has zero past weight.
- Guardian powers documented as trusted are a centralisation note, not an exploit.
- Buying real tokens to win a vote is market behaviour, not a bug, unless the cost is near zero (flash loan) or quorum math is broken.

<a id="11-mev-frontrunning"></a>
## 11. MEV and front-running exposure

_Scope:_ Transactions whose outcome changes for the worse when someone else orders around them.

**Questions a hunter asks**

- Does any user action swap, mint or redeem against a price that a searcher can move first (sandwich), and does it accept a user-supplied minOut/maxIn and deadline?
- Are slippage parameters hard-coded to 0 or computed on-chain from the same manipulable spot price?
- Can a first-come action (claim, initialise, register a name, set a pair, create a pool with a predictable address) be copied from the mempool and executed first?
- Is there a commit-reveal where reveal leaks before commit binds, or commit does not bind the sender?
- Are rewards or rate changes predictable so a deposit just before and withdraw just after captures them (just-in-time liquidity, harvest sandwich)?
- Does approve(x) followed by approve(y) allow the spender to use both (approval race)?
- Are CREATE2 salts or factory deployments front-runnable to squat the address or initialise it?

**Code shapes that signal it**

- swap(amountIn, 0, path, to, block.timestamp) or amountOutMin computed from getAmountsOut in the same call.
- Public harvest()/compound() that swaps rewards with no slippage control.
- claim(bytes32 secret) where the secret is in calldata and the payout goes to msg.sender.
- Deterministic deploy + separate initialise transaction.

**Invariants to write as Foundry / fuzz properties**

- Slippage: for any user swap, amountOut >= user's minOut, and the function exposes minOut/deadline to the user.
- Ordering independence: for two users' actions A, B, each user's outcome under order (A,B) vs (B,A) differs by at most the expected price impact, never by stolen value.
- Commit binding: a reveal by an address other than the committer, or without a matching earlier commit, never succeeds.

**Minimal PoC sketch**

Simulate the sandwich in one test: attacker swaps first to move the price, victim's transaction executes with its actual slippage parameters, attacker swaps back; assert attacker profit > fees and victim received less than a fair minOut. For mempool copy: have the attacker call the same function with the victim's calldata first and show they receive the victim's payout.

**False-positive traps (why a flag is often not a bug)**

- Generic sandwich exposure on a router where the user sets minOut is user error, not a protocol bug.
- Keeper/harvest sandwiches whose maximum extractable value is below the swap fee or capped by a slippage bound.
- Front-running that only reorders equal-value outcomes (no one loses) is not a finding.
- Private-mempool assumptions: many programs exclude pure MEV; check scope.

<a id="12-denial-of-service"></a>
## 12. Denial of service

_Scope:_ Ways an attacker (or ordinary growth) makes core functions revert or become too expensive, locking funds.

**Questions a hunter asks**

- Are there loops over arrays that users can grow (holders, positions, orders, reward tokens), and is there a bound or pagination?
- Does a function push payments to many recipients so one reverting recipient (contract without receive, blocklisted address, hook that reverts) blocks everyone?
- Can anyone make a required precondition false: front-run with a dust deposit, donate to break an equality check (balance == expected), or fill a queue?
- Can a griefer create an unbounded number of cheap entries (zero-amount positions, many tiny bids) that later functions must process?
- Does a revert in an external dependency (paused oracle, paused token, bridge) brick withdrawals with no fallback?
- Do strict equality checks on balances (require(balance == x)) break after a forced transfer of ETH or tokens?
- Can a call be made to run out of gas deliberately with the 63/64 rule leaving the caller in an inconsistent state?
- Returns-bomb: does a low-level call copy unbounded returndata into memory?

**Code shapes that signal it**

- for (uint i; i < users.length; i++) with users.push in a public function.
- Loops that do external calls with require(success).
- require(address(this).balance == accounted) or require(token.balanceOf(this) == total).
- Withdraw queues processed FIFO where one bad entry blocks the head.
- (bool ok, bytes memory data) = target.call(...) on an untrusted target.

**Invariants to write as Foundry / fuzz properties**

- Liveness: for any reachable state, every user with a positive balance can withdraw it (or the withdrawal is blocked only by a documented admin pause) within a bounded gas budget.
- Gas bound: gas used by core functions stays below a fixed ceiling (e.g. 10M) for any number of attacker-created entries up to the fuzz bound.
- Isolation: one recipient's revert never prevents other recipients' payouts.
- Forced-transfer tolerance: core functions still succeed after vm.deal / direct token transfer to the contract.

**Minimal PoC sketch**

Have the attacker add N cheap entries (vm.prank in a loop), then call the core function with gasleft-limited call or measure gasleft() before/after and assert it exceeds the block gas limit. For revert griefing, register a recipient contract whose receive() reverts and show distribute()/withdrawAll() reverts for everyone. For equality break, selfdestruct-send or transfer 1 wei to the contract and show the check fails.

**False-positive traps (why a flag is often not a bug)**

- A loop bounded by an admin-only list (operators, assets) is a centralisation concern, not attacker DoS.
- Pull-based withdrawals already isolate recipients: one failure only blocks the failing account.
- Griefing that costs the attacker more than it costs the victim and is easily recovered may be low severity or out of scope.
- Gas exhaustion that requires more entries than the attacker can afford at realistic gas prices; quantify the cost.

## Sources

Read while drafting:

- General smart-contract security knowledge held by the author model (no documents were opened while drafting).

Permitted public catalogues this draft is meant to be consistent with (named by the task; not opened in this session):

- Cyfrin audit-checklist
- transmissions11/solcurity
- kadenzipfel/smart-contract-vulnerabilities
- SWC registry (class descriptions)
- Solidity documentation; OpenZeppelin Contracts documentation

No protocol incident, individual audit finding, CTF repository or reserved/sealed evaluation source was read or referenced.
