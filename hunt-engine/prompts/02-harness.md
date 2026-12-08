# AI step 02 — Write the shared Chimera harness (Setup / TargetFunctions / Properties)

The engine ran a GENERIC harness (`{run}/stage2/harness/`). Replace it with a target-specific one.
Layout follows Recon-Fuzz/chimera (MIT, vendored `{engine}/vendor/chimera`). The SAME files run on
Foundry invariant, Medusa, Echidna 2.4, ItyFuzz, forge --symbolic, Halmos and Echidna verification mode.

## Write these files into `{run}/ai-tasks/harness/`
- `Setup.sol` — `abstract contract Setup is BaseSetup` with `function setup() internal virtual override` that deploys the
  real system (factories, pools, gauges, tokens: use `HuntMockToken` from `./HuntMockToken.sol`), funds actors
  `0x10000/0x20000/0x30000`, approves. Keep `address[] actors; address currentActor;`. Import `vm` from `@chimera/Hevm.sol`.
  **Cross-chain (LayerZero V2 OApp/OFT/composer) code MUST be deployed, not skipped:** use the engine's offline mock
  (`./HuntLzHarness.sol`, copied in automatically). `Setup is BaseSetup, HuntLzBase`; call `_lzInit(2)` (hub `lzEp[0]`,
  spoke `lzEp[1]`, eids 30101/30102); pass `address(lzEp[k])` as each OApp/OFT/composer endpoint; `setPeer` both ways;
  fund actors with ETH (`vm.deal`) for fees. `Properties is Setup, Asserts, HuntLzProps` (gives
  `property_lz_no_natural_revert`). `TargetFunctions is BaseTargetFunctions, Properties, HuntLzTargets` (gives
  `lz_deliver/lz_deliverAll/lz_deliverCompose/lz_setDelay/lz_injectFailure`; they are `virtual`, override them to add
  ghost tracking). Add one wrapper per user-facing cross-chain entry (OFT send with and without composeMsg, every
  composer command/oftCmd, messenger calls, direct composer entry points like depositAndSend). Restriction/blacklist
  properties must hold on EVERY path (direct, proxy/composer, compose), see promise X-PARITY.
  One broken global property masks every other cause of it, so give the LZ properties clean signal (v1.3):
  override `_lzAdminFrozen()` (documented pause/freeze/blacklist state), `_lzUserError(err)` (documented user
  preconditions, by selector via `_sel(err)`, e.g. "nothing to unstake"), and `_lzComposeSilentFail(i, pk0)` for
  composers that try/catch and refund (LZ `VaultComposerSync`: a refund is a new packet sending the INPUT token back,
  `lzHub.packetSender(k)`). Tag each send right after it with `_lzTagLast(flow)` (0..3, one per user flow: plain
  bridge, compose deposit, compose redeem/cooldown, messenger) so `property_lz_flowN_no_clean_revert` breaks per flow.
  Use `property_lz_no_clean_revert` + the flow properties; keep `property_lz_no_natural_revert` only as a raw signal.
  Template: `examples/brix-recheck-harness` (Setup/TargetFunctions crosschain section).
- `Properties.sol` — `abstract contract Properties is Setup, Asserts`. One `function property_<name>() public returns (bool)`
  per selected promise (rarest first), each preceded by `/// promise <PROMISE-ID>`. Use ghost variables updated in
  TargetFunctions for sums (claimed, funded, credited time) — never re-derive with the contract's own buggy math.
- `TargetFunctions.sol` — `abstract contract TargetFunctions is BaseTargetFunctions, Properties`. Clamped wrappers
  (`between(...)`) for every user/keeper action, `vm.prank(currentActor)`, plus `hunt_warp(uint256)` and
  `hunt_switchActor(uint256)`. Tag wrappers that move funds with ` /// @money` right after `public`.
  Do NOT hard-code a known exploit sequence: properties + clamped actions only, let the fuzzers search.

Promises to bind: `{run}/stage1/promises-selected.json`. Hypotheses: `{run}/ai-tasks/out/hypotheses.json` (if step 01 ran).
Then run: `{engine}/hunt resume {run} --from-stage 2`.
Compile check first: `cd {run}/workspace && forge build`.

v1.4 rules (Megapot blind #3: the library handed over 59 promises, the harness wrote 9 properties, 1/11 caught):
- Coverage: every one of the first 20 promises in `promises-selected.json` is either bound to a property (`/// <ID>`
  directly above it) or listed in `promise-coverage.json` next to the harness files as `{"<ID>": "n/a: <reason>"}`.
  The engine reports any gap before fuzzing (`stage2/promise-coverage.json`). "Too generic" is not a reason.
- Admin in the action set: every admin setter that settlement / a pending request / an open period reads goes into
  TargetFunctions as an admin wrapper callable WHILE a period or request is open (K01). Ignore only setters that are
  pure kill switches; say so in promise-coverage.json.
- Caps after every path: a cap property is checked after settlement, rollover and compounding, not just deposit, and an
  admin "lower the cap" wrapper exists (K02).
- External providers (VRF, entropy, oracle, relayer) are mocks with their own counters starting at 0, and a wrapper can
  swap the provider while a request is pending (K03).
- Attacker-chosen calls: if the code calls a user-supplied target with user-supplied data (relay/bridge/swap data), the
  wrapper takes `to` and `data` from the fuzzer, with the custodied token/NFT addresses and transfer/approve calldata as
  clamped choices (K04). Never fix the relay target to a mock.
- Gas: loops over user-growable sets get a property `gasleft() delta < 30M` (or the chain's block limit) at the largest
  set the fuzzer can build cheaply (G11).
- Callers that receive ETH: actor and keeper contracts (and the harness itself if it calls payable paths) have
  `receive() external payable {}` so refunds don't fake a liveness break.

v1.5 rules (Olas blind #4, TSK 8 Dec 2026):
- Review claims first: if `{run}/ai-tasks/review/*/claims.json` exist, every claim gets a property tagged
  `/// claim <id>` directly above it (built from its `property_sketch`), before any library promise. The engine reports
  proven claims left unbound (`stage2/review-proofs.json`).
- A guard promise applies only while the guard is on. Any property about what a guard / pause / allowlist prevents is
  written as `if (!guardActive()) return true;` (or the target's equivalent) when switching the guard off is documented
  admin behaviour. Olas: 5 of 14 breaks needed the DAO to pause the guard first, which is by design.
- Guards and verifiers (K06): for every call a guard can approve, the wrapper lets the fuzzer choose the ETH value and
  every address / amount argument the guard does not read (refund address, recipient, fee fields). Property: after an
  approved operation, the custodian's ETH and tokens only went to the allowlisted target.
