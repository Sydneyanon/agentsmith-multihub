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
