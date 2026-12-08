# AI step 02 — Write the shared Chimera harness (Setup / TargetFunctions / Properties)

The engine ran a GENERIC harness (`{run}/stage2/harness/`). Replace it with a target-specific one.
Layout follows Recon-Fuzz/chimera (MIT, vendored `{engine}/vendor/chimera`). The SAME files run on
Foundry invariant, Medusa, Echidna 2.4, ItyFuzz, forge --symbolic, Halmos and Echidna verification mode.

## Write these files into `{run}/ai-tasks/harness/`
- `Setup.sol` — `abstract contract Setup is BaseSetup` with `function setup() internal virtual override` that deploys the
  real system (factories, pools, gauges, tokens: use `HuntMockToken` from `./HuntMockToken.sol`), funds actors
  `0x10000/0x20000/0x30000`, approves. Keep `address[] actors; address currentActor;`. Import `vm` from `@chimera/Hevm.sol`.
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
