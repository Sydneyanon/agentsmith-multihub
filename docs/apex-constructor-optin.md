# APEX: opt-in constructor arguments (candidate, not active)

**Status: CANDIDATE. NOT ACTIVE.** No pipeline, step, worker, cycle or script passes the option, except this candidate's own tests and
its dev-half measurement script. The default behaviour of APEX is unchanged, byte for byte. Turning it on anywhere needs the owner's
decision.

Context: the overnight run of 4 Dec 2026 (`docs/research-runs/brain-overnight-2026-12-04/README.md`, APEX section, and
`analysis/apex-limits.json`) found 610 contracts that abstained at deployment. The two top reasons were constructor parameters of `ERC20`
(155) and `ERC1967Proxy` (78). Owner decision 5 there asks for an opt-in fix with the default byte-identical. This document describes
that candidate.

## 1. Root cause

`apps/api/src/apex/engine/state-explorer-prototype.ts`. Line numbers are at the base commit `9e7b87c`. They are 175, 182 and 334 after
this change.

- **Line 314, `Engine.deploy`.** For each constructor in the linearisation, base first, the engine calls
  `argsFor(ctor, DEPLOYER, EXPLORER_DOMAIN(false))`. When that returns `null`, it throws
  `Unsupported("constructor parameters of <C>")`. Line 319 turns this into
  `deployment not modelled: constructor parameters of <C> (abstained(other@unknown))`.
- **Lines 162 to 174, `argsFor`.** This is the explorer's argument generator for entry points, reused for constructors. It accepts a
  parameter only if its type starts with `int`/`uint` (value 1e18), `address` (the deployer, `owner0`) or `bool` (`true`). It returns
  `null` (line 169) for everything else.
- **Types refused:** `string`, `bytes`, `bytesN`, enums, structs, contract and interface types (`IERC20`, `IUniswapV2Router02`), function
  types, and arrays of any refused element type.
- **Why they are refused:** the generator was written for the interpreter's value model of entry-point calls, which has amounts, actors
  and booleans. It has no rule for the other types.
- **Arrays the prefix test lets through.** The test is a prefix match, so `address[]` and `uint256[]` pass it and get a scalar (`owner0`,
  1e18), not an array. This is a latent, silent mis-modelling in the default path. It is recorded here and not changed.
- **Base arguments are never read.** The default never reads the arguments a derived contract passes to its bases, whether in the
  constructor's base list (`constructor() ERC20("A", "B")`) or in the inheritance list (`contract T is Capped(1000)`).
  - `Interp.withModifiers` skips constructor "modifiers": `simulate.ts:188`.
  - The parser discards the inheritance-list arguments.
  - Each base constructor gets its own synthetic arguments from `argsFor`. A string base therefore makes the whole deployment abstain,
    even when the derived contract supplies literals.
  - A uint base gets 1e18 instead of the supplied value, silently. This is a second default-path infidelity, also recorded and not
    changed.
- **Why the overnight counts look the way they do.** The recovered sources are flattened files, and the shadow runs every deployable
  contract in a file. Many of the `ERC20`/`ERC1967Proxy` abstentions are OpenZeppelin's own non-abstract `ERC20(string, string)` and
  `ERC1967Proxy(address, bytes)` deployed on their own. Others are project contracts whose base is one of those.

## 2. The option

The option is `constructorArgs: "refuse" | "synthesize"`. The default is `"refuse"`, and leaving the option out is the same as
`"refuse"`. It is accepted by:

- `ExploreOptions`: both strategies.
- `new Engine(sources, contract, { constructorArgs })`.
- `computeApexShadow({ ..., constructorArgs })`.

The code is in `apps/api/src/apex/engine/constructor-args.ts`, and its header documents every rule. In summary:

- **Scope.** The option acts only on deployments the default refuses: some constructor in the linearisation has a parameter `argsFor`
  does not accept. Any other contract deploys exactly as by default, and the record says `path: "default"`. On a refused deployment,
  every constructor argument is resolved most-derived first.
- **Supplied arguments.** If a more-derived contract passes the argument (constructor base list or inheritance list), the interpreter
  evaluates the expression in that constructor's frame, with its own resolved parameters bound. String literals stay the interpreter's
  `<str>` placeholder and keep its `string-literal` approximation.
- **Synthesized arguments.** Deterministic, the same for every contract:

  | type | value | approximation |
  |---|---|---|
  | `uintN` / `intN` | 1e18, or 18 if the type cannot hold 1e18 (`uint8`) | no (the default also gives 1e18) |
  | `address` | `owner0`, the deployer | no (the default also does) |
  | `bool` | `true` | no (the default also does) |
  | `string` | `<str>`, the string-literal placeholder | `synthesized-argument` |
  | `bytes` | `0x` (empty) | `synthesized-argument` |
  | `bytesN` | 0 | `synthesized-argument` |
  | `T[]`, with `T` elementary | `[]` (empty) | `synthesized-argument` |

  Nothing else is synthesized: structs, enums, contract or interface types, fixed-size or nested arrays, function types. The deployment
  then abstains with `constructor parameters of <C> (cannot synthesize <name> (<type>): ...)`.
- **ERC1967Proxy-shaped constructors.** The shape is: a contract named `*Proxy` in the owner's linearisation, with address parameter(s)
  and exactly one `bytes`.
  - The first address is an implementation from the same sources. It must be deployable, must not be a proxy, and must look like an
    implementation: it inherits `Initializable` or `*Upgradeable`, or defines `initialize`.
  - If there are several, the one with the longest linearisation is used, then the first by name. It is passed as the symbolic address
    `impl:<Name>`.
  - Other address parameters (an admin) are the deployer. The data is empty.
  - If there is no implementation, the deployment abstains with
    `constructor parameters of <C> (ERC1967Proxy-shaped constructor: no implementation contract in the compilation unit)`.
- **Values the interpreter cannot hold.** A synthesized value that breaks the interpreter's numbers (for example `10 ** decimals` with
  1e18) gives an abstention, `synthesized constructor arguments led to a value the interpreter cannot hold (...)`, instead of an engine
  error.
- **Records.** Every argument, supplied or synthesized, is recorded in `report.deployment` (`ShadowContract.deployment` in the shadow
  result) with its contract, index, name, type, value, source (`supplied`, `synthesized`, `proxy-implementation`, `proxy-data`), the
  rule or supplier, and whether it is an approximation. The proxy choice also records the candidates it was chosen from.
- **Consequences for the gate.** Placeholders sit on the deployed root, as any approximation at deployment does. So no counterexample from
  such a deployment can become a violation: the gate counts support as withheld, with kind `synthesized-argument`. The option buys
  deployment, exploration and coverage, not claims.
- **Not recordable.** A shadow result produced under the option carries extra fields, so the strict record schema
  (`shadow-record.ts`) refuses it. It cannot reach the research store by accident.

New approximation kind: `synthesized-argument` (`fidelity.ts`). Only the option emits it.

Not changed: `simulate.ts`, `parser.ts`, `registry.ts`, `template-author.ts`, `derive.ts`, anything under `eval/` or `docs/research-runs/`.

## 3. Tests

The tests are offline. They are in `apps/api/src/apex/testing/constructor-args.test.ts`, with self-authored fixtures in
`constructor-args-fixtures.ts`. There are 17 tests.

**(a) Option off: byte-identical.**

- The tests pin the sha256 of the whole cost-free `computeApexShadow` result for 6 fixtures (`ERC20_LIKE`, `DERIVED_TOKEN`,
  `PROXY_WITH_IMPL`, `PROXY_ALONE`, `STRUCT_PARAM`, `PLAIN_PARAMS`). The digests were computed with the engine at `9e7b87c`, before the
  option existed. Each digest is checked with the option absent and with `"refuse"`.
- They also pin two `exploreStateInvariants` reports: baseline on `ERC20_LIKE`, deep on `PLAIN_PARAMS`.
- They pin the exact abstention reason and record for a constructor-parameter contract:
  `deployment not modelled: constructor parameters of Erc20Like (abstained(other@unknown))`, located at its definition, line 11.

**(b) Option on.**

- The ERC20-like contract (`string name, string symbol, uint8 decimals`) deploys and is explored: 3 of 3 entry points completed.
- A derived token deploys with the base arguments it supplies:
  - `1000` from the inheritance list;
  - `"My Token"` and `"MYT"` from the constructor base list, as `<str>` placeholders.
- The ERC1967Proxy-shaped contract deploys behind `VaultImpl`, with empty data.
- The same proxy with no implementation abstains with the documented reason.
- A struct parameter is refused, with the parameter's name and type in the reason.
- The `10 ** 1e18` case abstains with a stated reason.
- A contract the default already deploys gets the identical report, apart from `deployment: { path: "default" }`.

**(c) Synthesized arguments are reported.** Each test asserts the full `deployment.arguments` record. The synthesis rules and the proxy
shape have their own unit test.

**Runs**, on the final code:

| Command | Result |
|---|---|
| `npx vitest run apps/api/src/apex scripts/brain-cycle` | 20 files, 210 tests passed, 0 failed |
| `npm run -s typecheck` | passed |
| `npm test` (full unit suite) | 2146 passed, 26 skipped, 1 failed: the known `brain/forge/selection.test.ts` split guard (owner decision 4 of the 4 Dec run). Its only offender is `scripts/brain-cycle/experiments.ts`, which was already there. The measurement script imports `half`, so it adds no new offender. |
| `bash eval/verify-frozen.sh` | all manifests, labels and candidates OK |

## 4. Effect on development data (dev half only)

**Data and method.**

- Data: the recovered-run index, `docs/research-runs/brain-overnight-2026-12-04/recovered-run/flat-index.json`, with 466 rows.
- Split: the Stage 3 rule, `half()` in `eval/loop/grade-selection.ts`. A row is dev when the first hex digit of `sha256(entry)` is at
  most 7. That gives 246 dev rows, covering 209 entries. The unseen rows were not opened, read or scored.
- Script: `scripts/apex-ctor-optin-dev.ts`. It runs each dev file through `computeApexShadow` exactly as `apexRaw` in
  `scripts/brain-cycle/apex.ts` does (path `contracts/x.sol`, `APEX_CYCLE_LIMITS`), once with the option absent and once with it on.
- Determinism: the results (both modes) were identical across repeated runs.

| dev half, 246 files, 708 contracts | default | option on |
|---|---:|---:|
| files where APEX ran (≥1 contract explored) | 121 | 148 (+27) |
| contracts explored | 208 | 258 (+50) |
| contracts abstained at deployment | 322 | 272 |
| … of which for constructor parameters | 182 | 92 |
| contracts with no entry points | 178 | 178 |
| engine errors | 0 | 0 |
| would-be hypotheses | 5 | 5 (the same: the newly deployed contracts claim nothing) |
| candidates withheld because of `synthesized-argument` | 0 | 5 |

**What changed:**

- No contract or file lost anything: the 208 explored contracts stayed explored, and they are unaffected by construction.
- 50 contracts went from abstained to explored: 27 `ERC20` (mostly OpenZeppelin's own `ERC20` in flattened files), 2 `BEP20`, and 21
  others such as `BEP20Detailed`, `ERC1155`, `HunnyToken` and `ERC677BridgeToken`.
  - 16 of them used supplied base arguments.
  - Across the 50, 103 arguments were synthesized.
- Of the 182 constructor-parameter abstentions, 50 deploy now. The other 132 still abstain:
  - 56: proxy-shaped with no implementation contract in the file (`ERC1967Proxy`, `TransparentUpgradeableProxy`,
    `UpgradeabilityProxy`, `AdminUpgradeabilityProxy`, `ERC1967CollectionProxy`). The flattened proxy files hold the proxy library and
    no implementation.
  - 28: a parameter that is a contract, interface or struct, which is not synthesized. Examples: `IPoolAddressesProvider`, `IFYToken`,
    a `BabyToken` parameter.
  - 46: deeper features, now that the arguments no longer block. The counts are other-contract 13, external-call 12, other 9 (e.g.
    `type(uint256).max`, unresolved calls), block 4, hashing 4, array 2, and 2 reverts in the constructor's own `require`.
  - 2: a synthesized 1e18 made `10 ** decimals` too large for the interpreter (`CoinToken`).
- 92 is larger than 132 − 46 − 2 = 84 because of 6 contracts that previously abstained on a deeper feature in an earlier base constructor,
  for example `index base _roles[role].members`. Argument resolution now happens before any constructor runs, so they abstain at their
  unsynthesizable contract-typed argument instead.
- The remaining top deployment reasons under the option are:
  - proxy without an implementation: 26 + 13 + 6 + 5 + 3;
  - inline assembly: 26, unchanged;
  - interface casts (`IUniswapV2Router02`, `IERC20`): 7 each;
  - `new`: 6.

**Disclosure.** The narrow-integer rule was changed once after seeing dev results.

- The first version gave a type that cannot hold 1e18 its largest value, `uint8` → 255.
- On the dev half, that version deployed 48 contracts (26 more files ran).
- It also produced 2 reverts (`10 ** 255` overflow) and 2 engine errors (`10 ** 1e18`, `Maximum BigInt size exceeded`).
- The rule became 18 (fits every integer type, and is the usual `decimals`), and those engine errors became an explicit abstention.
- The numbers above are for the final rule. Both runs used dev data only.

## 5. What this is not

- It is a **candidate**. It is not active anywhere: no cycle, shadow step, worker or experiment passes the option.
- It is not validated and not demonstrated:
  - BUILT: yes.
  - CONNECTED: no.
  - VALIDATED: no.
  - DEMONSTRATED: no.
- It produces no new claims. Every deployment it enables carries placeholders, so the gate withholds any violation from it.
- Turning it on is the owner's decision. Before any use as evidence, it would need a preregistered experiment on unseen material.
- The two default-path infidelities found here are recorded, not fixed. Fixing either would change the default output:
  - `address[]`/`uint256[]` constructor parameters are given scalars;
  - supplied uint base arguments are ignored in favour of 1e18.
