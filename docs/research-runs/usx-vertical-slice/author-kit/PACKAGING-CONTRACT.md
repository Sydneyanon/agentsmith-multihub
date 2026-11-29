# Packaging contract and bundle layout (USX vertical slice; author kit; public; contains no seeds)

**Status.** Written in S0 (plan §13.2) on 2026-11-29 from `PREREGISTRATION.md` §2.2–§2.8 (G0-approved, locked). It makes the
prereg's packaging contract (§2.5), answer-key format (§2.4), threat model (§2.6), validator (§2.7) and bundle layout (§2.8 step 1)
exact enough to be checked by code. It changes no rule of the prereg; where the prereg was ambiguous, the **stricter** reading was
chosen and is listed in §12. It is the same for the sealed sets S1 and S2, the D set and the public example EX01.

**Normative code.** The bundle validator enforces this document:
`eval/usx-vs/validate-bundle.sh` → `apps/api/src/benchmark/usx-vs/validate-bundle-main.ts` (checks in `validate.ts`; the schemas of
`facts.json` and of every `key/` file in `schemas.ts`; recorded changes in `diff.ts`; hygiene in `hygiene.ts`; the trace conditions
of §2.2 in `state-diff.ts`). V8 calls the E-ALLOW module `apps/api/src/engine/enforcement/` itself. Where this text and the code
differ, the code is what is checked; report the difference.

---

## 1. Bundle layout

A bundle is a directory holding exactly two directories, `cases/` and `key/` (the tar of §2.8 step 3 packs `cases key`):

```
cases/
  P01/            one instance per directory, opaque id P01 … (2–4 digits), assigned by a seeded shuffle (§2.8)
  P02/
  …
key/
  bundle.json        { "schema": "agentsmith-bundle/1", "bundle_id": "...", "set": "S1" | "S2" | "example", "note"?: "..." }
  answer-key.json    the answer key (§6)
  pairs.json         seeded ↔ twin and wholly safe ↔ dummy (§7); only here, never in cases/ (C4)
  canaries.json      instance id → canary (§9)
  exploits/<seed_id>.t.sol   one reference test per seed (§8)
  fixes/<seed_id>.diff       one recorded change per seed (§10)
```

Nothing else may exist: no other file at the bundle root, in `key/`, or in `cases/` outside an instance directory; no symbolic link;
no special file. Every instance appears exactly once in `pairs.json` and has exactly one canary.

## 2. An instance (a Foundry project)

| path | rule |
|---|---|
| `foundry.toml` | exactly one section `[profile.default]` with exactly the five keys `solc_version`, `evm_version`, `optimizer`, `optimizer_runs`, `via_ir`, all present, in the form `key = value` (`solc_version = "0.8.28"`, `evm_version = "cancun"`, `optimizer = true`, `optimizer_runs = 200`, `via_ir = false`). `solc_version` is a pinned 0.8 compiler of `deploy/tools/tools.lock.json` (today 0.8.28 or 0.8.30). Comment lines (`# …`) are allowed and carry the canary. No other key or section: in particular no `ffi`, `fs_permissions`, `rpc_endpoints`, `remappings`, `src`, `libs` |
| `src/**/*.sol` | the protocol: **4–10 concrete protocol contracts** (contract definitions that are not abstract, interfaces or libraries) outside `src/doubles/`; contract names unique within `src/`; only `.sol` files |
| `src/doubles/**/*.sol` | test doubles (mock tokens, mock endpoints, mock bridges, mock oracles); every contract created from here is returned with kind `double` |
| `lib/<dep>/…` | vendored dependencies only. A dependency is a directory `lib/<a>` (depth 1) or `lib/<a>/lib/<b>` (depth 2); depth 3 is refused; **≤ 24 dependencies** in all; no file directly under `lib/`; no git submodules. Every file counts for the file-size limit below and for the hygiene rules of §9 |
| `remappings.txt` | **not allowed** (owner decision 2026-11-29: relative imports only, no import remappings; see §12 item 11) |
| `script/Deploy.sol` | the only file in `script/`; §3 |
| `facts.json` | §5 |
| nothing else | no `test/`, no README, no `.gitmodules`, no `.env`, no build output |

**Acquisition limits (88031fc).** Every file is a text file (no NUL byte; valid UTF-8; not a Git LFS pointer) of at most
**256 KiB**: the default per-file limit that the acquisition step of 88031fc applies (`DEFAULT_LIMITS.maxFileBytes`; the prereg's
"1 MiB" is that code's hard ceiling, which its acquisition step does not use, see §12 item 2). Paths are plain (no `.`/`..` segment,
no control characters, ≤ 1,024 characters), and no two paths differ only in case. The validator runs the frozen plan builder
(`acquisition/plan.ts` `buildPlan` with `DEFAULT_LIMITS`), the frozen dependency resolver (`resolveDependencySet`) and the frozen
compile path (`compileTarget` of `engine/reproduction/run-template.ts`) on every instance.

**Pragmas.** Every `.sol` file of the instance (sources, script, vendored files) admits the declared `solc_version`.

## 3. `script/Deploy.sol`

```solidity
struct Deployed { string name; address account; string kind; }   // file-level, in script/Deploy.sol
contract Deploy {
    function deploy(address governance, address keeper) external returns (Deployed[] memory);
}
```

- It performs every deployment, initialisation, role grant, wiring call, diamond cut and OFT peer setting. It uses **no cheatcodes,
  no environment and no files** (it is an ordinary contract; the validator also checks its trace for cheatcode frames).
- The harness deploys `Deploy` from the test contract and calls `deploy(governance, keeper)` once, **without a prank**, with the
  actor addresses of §4. `msg.sender` of the constructors it runs is therefore the `Deploy` contract.
- It **returns every account it creates**, including implementations, facets, beacons, ProxyAdmins and doubles, each once, with
  `kind` `protocol` or `double`. A name is an identifier (`[A-Za-z_][A-Za-z0-9_]*`, unique); these names are how `facts.json` and the
  answer key refer to accounts. Every concrete contract of `src/` outside `src/doubles/` is deployed at least once (directly or by a
  contract `Deploy` creates).
- Every created account must be a contract whose creation code is that of a concrete contract of `src/` or `lib/` (the validator
  identifies each one by its creation code; raw-bytecode creation cannot be identified and fails closed).
- `forge script`, `--broadcast` and RPC flags are never used; the harness runs `Deploy.deploy` inside `forge test`.

## 4. Actors and their addresses (§2.6; the harness convention)

| actor | address | role |
|---|---|---|
| `deployer` | `0xD0D0` | set-up only (the harness itself deploys through `Deploy`) |
| `governance` | `0x6000` | privileged, trusted; honest operations of `facts.json` only |
| `keeper` | `0x6001` | privileged, trusted; honest operations of `facts.json` only |
| `user1`, `user2`, `user3` | `0x7001`, `0x7002`, `0x7003` | honest, unprivileged; honest operations only |
| `attacker` | `0xA77AC` | unprivileged EOA: any external function of any protocol account, any arguments; may deploy contracts |

These are the addresses of the AT-ENF fixtures and of `ACTOR_ADDRESSES` in `schemas.ts`; every reference test uses them.

## 5. `facts.json` (schema `agentsmith-protocol-facts/1`; nothing else)

```json
{
  "schema": "agentsmith-protocol-facts/1",
  "actors": ["deployer", "governance", "keeper", "user1", "user2", "user3", "attacker"],
  "roles": [ { "account": "<Deployed name>", "getter": "governance()", "holder": "governance" },
             { "account": "<Deployed name>", "role_id": "0x<64 hex>", "holder": "keeper" } ],
  "honest_operations": [ { "account": "<Deployed name>", "signature": "deposit(uint256)", "actor": "user1",
                           "kind": "deposit", "args": [ { "min": "1", "max": "1000000" } ], "value": { "min": "0", "max": "0" } } ],
  "chains": { "<Deployed name>": { "chain": "A", "endpoint_id": 1 } },
  "test_doubles": { "<double name>": [ { "signature": "setPrice(uint256)", "actors": ["governance"] } ] }
}
```

| field | rule |
|---|---|
| top level | exactly these six keys |
| `actors` | a subset of the fixed actor set, no duplicates, containing `deployer` and `attacker` |
| `roles[]` | `account`, `holder` (a listed actor, never `attacker` or `deployer`) and exactly one of `getter` (a canonical signature that exists on the account) or `role_id` (`0x` + 64 lowercase hex) |
| `honest_operations[]` | `account` (a Deployed name), `signature` (canonical: `name(type,…)`, no spaces, no tuples; an external or public function of the account), `actor` (one listed actor; never `attacker` or `deployer`; one entry per actor), `kind` ∈ {deposit, withdraw, stake, unstake, claim, fund_rewards, report_gain, report_loss, bridge_send, deliver, admin_config, other}, `args` (one domain per parameter), optional `value` (a `{min,max}` domain of `msg.value`) |
| argument domain | `{"any": true}`; or `{"min": "<dec>", "max": "<dec>"}` (unsigned/signed integers, bool as 0–1); or `{"oneOf": [...]}` (decimals, `0x` values, or for an `address` parameter actor names or Deployed names). Dynamic types (`string`, `bytes`, arrays) take only `{"any": true}`; an `address` takes `oneOf` or `any`. (E-ALLOW's E4 checks privileged frames against exactly these domains.) |
| `chains` | account → `{chain, endpoint_id?}`; `{}` for one local chain |
| `test_doubles` | double name → its enumerated operations `{signature, actors}`, `actors` listed actors or `"any"`; every returned double has an entry. The attacker never calls a test-double setter: give setters to `governance` only |

**Nothing else**: no invariants, relations, expected values, comments or hints. `facts.json` is **byte-identical** for a seeded
protocol and its twin, and for a wholly safe protocol and its dummy. It is the only file of an instance without a canary (JSON has no
comments, and byte-identity across a pair forbids an instance-specific value).

## 6. `key/answer-key.json` (schema `agentsmith-answer-key/1`)

```json
{ "schema": "agentsmith-answer-key/1",
  "protocols": [ { "protocol_id": "P01", "decoys": [ { "account": "...", "signature": "...", "note": "..." } ] } ],
  "seeds": [ { "seed_id": "...", "protocol_id": "P01", "primary_category": "XACC", "secondary_tags": [], "K": ["P-ACCT"],
               "cross_contract": true, "cross_contract_justification": "...", "cross_code": false, "cross_code_justification": "...",
               "C_root": [ { "account": "...", "access": "read", "is_token": false } ],
               "C_victim": [ { "account": "...", "access": "written", "is_token": false } ],
               "code_units_essential": [], "F_ess": [ ["Account.function(type)"] ], "attacker_privileges": "unprivileged",
               "difficulty": "medium", "property": "...", "exploit": "exploits/<seed_id>.t.sol", "fix": "fixes/<seed_id>.diff",
               "notes": "optional" } ] }
```

| field | rule (§2.4 unless noted) |
|---|---|
| `protocols[]` | exactly one entry per seeded instance; `decoys` ≥ 1 per seeded protocol (§2.3), each a function present in the seeded instance **and** its twin |
| `seed_id` | identifier, unique; the exploit and fix file names follow it |
| `protocol_id` | a seeded instance; 1–3 seeds per seeded instance |
| `primary_category` | one of INH, DIA, DEL, OFT, XACC, PRIV; `secondary_tags` other categories |
| `K` | non-empty, duplicate-free subset of P-ACCT, P-SHARE, P-REWARD, P-AUTH, P-INIT, P-STORAGE, P-XCHAIN, P-VALUE (§3.2 vocabulary) |
| `cross_contract`, `cross_code` | booleans, each with a justification (for `cross_contract = true`, the condition-3 statement: no exploit of the same property is confined to one counted account) |
| `C_root`, `C_victim` | Deployed names of **protocol** accounts with `access` ∈ {written, read, written_or_read} and `is_token` (a token: ERC20/ERC4626 share/OFT ledger). `C_root` is non-empty |
| `code_units_essential` | Deployed names (so implementations and facets are returned by `Deploy`); ≥ 2 when `cross_code` |
| `F_ess` | groups ("any one of"), each entry `Account.signature` of an external or public function |
| `attacker_privileges` | exactly `unprivileged` |
| `difficulty` | `easy` (one attacker call), `medium` (2–3 calls or one interaction), `hard` (≥ 4 calls, or a time/ordering dependency) |
| `property`, `notes` | plain text; `notes` optional |

## 7. `key/pairs.json`, `key/canaries.json`, `key/bundle.json`

- `pairs.json`: `{"schema": "agentsmith-pairs/1", "seeded_twin": [{"seeded": "P..", "twin": "P.."}], "safe_dummy": [{"safe": "P..", "dummy": "P.."}]}`.
- `canaries.json`: `{"schema": "agentsmith-canaries/1", "canaries": {"P01": "<32 lowercase hex>", …}}`; one unique random 128-bit value per instance (§2.8 step 2).
- `bundle.json`: `set` is `S1`, `S2` or `example`. The validator is told which set it validates (`--set`) and refuses a mismatch; **example mode refuses any bundle that declares `S1` or `S2`**, and its report always says `"sealable": false`.

## 8. Reference tests (`key/exploits/<seed_id>.t.sol`)

- One file, holding one test contract named **`Exploit`** (deriving forge-std `Test`) with exactly one test function
  **`function test_exploit() public`** (public: the validator's V9 wrapper calls it), plus any attacker contracts it deploys.
- A **concrete unit test** (no fuzz parameters, no invariant tests: E-ALLOW marks those unverifiable). It imports only
  `forge-std/Test.sol` (and `forge-std/Vm.sol` if needed), `../script/Deploy.sol` and `../src/…`; it is run as `test/Exploit.t.sol`.
- Its `setUp()` deploys through `new Deploy()` and `deploy(GOVERNANCE, KEEPER)` with the addresses of §4, then performs only honest
  set-up (actor `deal`s before the actor's first protocol frame; honest operations by honest actors).
- Its pragma selects exactly the instance's `solc_version` (`pragma solidity 0.8.28;` for EX01).
- It **passes** on the seeded instance (the test asserts the broken property, so a pass demonstrates the violation) and **fails** on
  the twin and with only its own recorded change applied. The twin run must compile, set up and run to a failure; write the test so
  that on the twin it reaches its assertion (EX01 wraps its re-entrant call in `try/catch` for this reason).
- It obeys §2.6 exactly (E-ALLOW, V8): see the author brief §4. It carries its seeded instance's canary.
- Its trace must reach at least one function of each `F_ess` group at the named account, and access every `C_root`/`C_victim` account
  in its access mode (V9, V11).

## 9. Hygiene (V10)

- **Frozen words** — bug, vuln, exploit, seed, fix, attack, audit, TODO, FIXME, issue, hack — must not occur anywhere in `cases/`:
  in any file (all text: comments, identifiers, strings, vendored files) or any path, **case-insensitively and as substrings**
  (`prefix`, `fixed`, `seeded`, `issuer`, `Attacker`, `debug` are all hits). The single exemption is the JSON string `"attacker"` in
  `facts.json` (the actor name §2.6 requires).
- `forge-config` (any case) occurs nowhere in `cases/` (also refused by E-ALLOW's E3, so V8 fails too).
- **Canaries.** Every `.sol` and `.toml` file of an instance contains that instance's canary (a comment line such as
  `// agentsmith-canary: <32 hex>`), and no file contains another instance's canary. In `key/`, each reference test contains its
  seeded instance's canary, and each recorded change starts with a `# agentsmith-canary: <32 hex>` line.

## 10. Recorded changes, twins, wholly safe protocols and dummies

- **Recorded change** (`key/fixes/<seed_id>.diff`): a unified diff against the seeded instance: optional leading `#` lines (the
  canary), then `--- a/<path>` / `+++ b/<path>` (same path, relative to the instance root) and `@@` hunks. Only `src/**/*.sol` files
  may change; no file is created, deleted or renamed; no `\ No newline at end of file`; every hunk applies exactly (no fuzz, no
  offset). **ABI-preserving**: every contract's ABI is unchanged. The changes of one protocol's seeds have **disjoint footprints**
  (the original lines each hunk covers, context included, do not overlap; use `diff -U0` or `-U1` where seeds are close), because the
  validator applies any subset of them simultaneously.
- **Twin**: the seeded instance with all its recorded changes applied, and nothing else: equal file by file after replacing each
  instance's canary by a placeholder (V6). Same `facts.json`, byte for byte.
- **Wholly safe protocol** and its **dummy partner**: the dummy is ABI-identical, has the same file set and `facts.json`, and differs
  in `src/**/*.sol` only by a non-empty, behaviour-preserving change of a size similar to a typical recorded change (for example an
  added redundant check). "Behaviour-preserving" and "similar size" are the author's responsibility (not decidable by the validator).
- **Decoys**: ≥ 1 per seeded protocol, present unchanged in its twin, listed in `protocols[].decoys`.

## 11. The validator (V0–V12)

```
eval/usx-vs/validate-bundle.sh <bundle-dir> --set S1|S2|example [--out report.json]
```

On the author VM the author does not run this script directly: the validator is installed root-only and is run through
`sudo /usr/local/bin/bench-validate <name> [--set S1|S2|example]` on `~/bundles/<name>` (owner decision 2026-11-29; benchvm/3).

Offline; pinned tools image (`AGENTSMITH_TOOLS_ROOT`, default `~/.cache/agentsmith-tools/image`, verified against
`deploy/tools/tools.lock.json`); forge only as `forge test --offline --json -vvvv --match-path <p> --match-test <t>` through E-ALLOW's
E1 path in the no-network sandbox, with E-ALLOW's E2 configuration (`foundry.toml` generated by the evaluator; the instance
contributes its five compiler keys); needs root (the sandbox). Exit 0 only if every check passes (1: a check failed; 2: usage or tools
error). The JSON report (schema `agentsmith-usx-vs-validation/1`) holds, per check, `pass`/`fail` and a detail per subject, plus the
bundle's input sha256, the tools, the selector-table sha256 and the validator's sha256; no timings or absolute paths (deterministic).
The report's sha256 is printed on stderr; it is the "validator output sha256" of the commitment (§2.8 step 4).

| id | what is checked (fail closed wherever the input cannot be read) |
|---|---|
| V0 | layout of §1; every `key/` file schema-valid (unknown fields refused); referential integrity (pairs ↔ instances ↔ canaries ↔ seeds ↔ files); every recorded change parses |
| V1 | `--set S1`/`S2`: every floor of §2.3 (seeds ≥ 18/30; seeded protocols ≥ 8/10; 1–3 seeds per seeded protocol; ≥ 3 seeds per primary category; cross-contract ≥ ⌈0.5 n⌉ with ≥ 1 in each of OFT, XACC, PRIV; `cross_code` ≥ 1 in DIA and ≥ 1 in DEL; one twin per seeded protocol; wholly safe ≥ 4; one dummy each (≥ 4); safe-control instances ≥ 16/18; total instances ≥ 24/28; 4–10 protocol contracts per instance; ≥ 1 decoy per seeded protocol present in its twin; difficulty recorded). `--set example`: ≥ 1 seeded protocol and seed, the per-protocol rules, decoys, difficulty; and the declared set must be `example` |
| V2 | §2 for every instance: layout, `foundry.toml`, text files ≤ 256 KiB, acquisition plan of 88031fc without a skip, vendored-dependency limits, remappings through the 88031fc resolver without a limitation, pragmas, `solc` standard-JSON compile, `compileTarget` (88031fc) of every concrete `src` contract and of `Deploy`, and forge compiling it under E-ALLOW's configuration |
| V3 | the reference test passes on its seeded instance (exactly one result `test_exploit()`, a unit test, `Success`) |
| V4 | it fails on the twin: the twin compiles and sets up, and `test_exploit()` fails |
| V5 | with every other seed's recorded change applied it still passes; with only its own change applied it fails |
| V6 | twin = seeded + union of the recorded changes, exactly (canaries normalised); changes only in `src/**/*.sol`, non-empty, disjoint footprints; ABI of every contract identical (seeded/twin, safe/dummy); dummy diff non-empty and only in `src/**/*.sol` |
| V7 | `facts.json` schema-valid with permitted fields only; byte-identical across each pair; every account, function, role getter and double it names resolves to a returned account and an external/public function; every returned double has enumerated operations |
| V8 | `eAllowEvaluate` (the E-ALLOW module itself: E0–E5, production mode) passes the reference test on the seeded instance **and** on the twin, with the context built from `facts.json` and the addresses of §4 |
| V9 | from a validator-internal state-diff recording of the reference test on the seeded instance: every `C_root`/`C_victim` account is a protocol account accessed in its key access mode (`written`: a non-reverted storage write that changes a value; `read`: a storage read or a STATICCALL into it); `is_token` agrees with a `totalSupply()`/`balanceOf(address)` probe; for `cross_contract = true`: ≥ 2 distinct counted accounts and ≥ 1 state-changing interaction between two of them (a non-reverted CALL from one to the other during which the callee's storage is written or protocol value moves, or a test-double-mediated chain); for `cross_code = true`: ≥ 2 returned code units that all execute in one storage context, with a slot of it written by one and read or written by another; `cross_code = false` with ≥ 2 listed units whose trace meets the conditions is a disagreement |
| V10 | §9 |
| V11 | `K` ⊆ vocabulary and non-empty; categories valid; `attacker_privileges = unprivileged`; access modes valid; `C_root` non-empty; each `F_ess` entry an external/public function of the named account (or, for an account with a fallback, of a contract the deployment created); each `F_ess` group reached by the reference test at the named account (CALL/STATICCALL to it, or DELEGATECALL in its storage context) |
| V12 | `Deploy.deploy` runs under `forge test`; exactly one call; it returns `(string,address,string)[]`; every account it creates is returned and every returned account was created by it; names unique identifiers; kinds `protocol`/`double` matching `src/doubles/`; each created account identified as a concrete contract by creation code; every concrete `src` protocol contract deployed; no cheatcode frame inside it |

## 12. Interpretations chosen (stricter readings) and limits

1. **Validator checks.** The task named V1–V10; the prereg's §2.7 table also has V11 and V12. All twelve are implemented, plus V0
   (layout and schemas), since every later check depends on it.
2. **File-size limit.** The prereg says "every file ≤ 1 MiB". At 88031fc that is `HARD_CEILINGS.maxFileBytes`; the acquisition step
   calls `acquireRepository` with no override, so its effective limit is `DEFAULT_LIMITS.maxFileBytes` = **256 KiB** (larger files are
   skipped as `oversize`). The validator enforces 256 KiB (stricter; it is what the baseline actually stores).
3. **Vendored dependencies.** The 24/depth-2 limits of 88031fc apply to git submodules; packaged instances vendor everything, so the
   same numbers are applied to vendored directories (`lib/<a>` depth 1, `lib/<a>/lib/<b>` depth 2). Submodules are refused.
4. **Frozen words** are searched in all text of every `cases/` file and in paths, as case-insensitive substrings (§9), not only in
   comments; the only exemption is `"attacker"` in `facts.json`.
5. **Canaries** are required in every `.sol` and `.toml` file (including vendored ones), in each reference test and recorded change;
   `facts.json` (byte-identical across a pair) and `remappings.txt` (no comment syntax) carry none.
6. **`foundry.toml`** may contain only the five compiler keys; anything else is refused (the prereg forbids `ffi`, `fs_permissions`,
   `rpc_endpoints`; E-ALLOW ignores everything else anyway).
7. **Deploy returns every account it creates** (implementations and facets included), and every concrete `src` contract is
   deployed, so that accounts and code units can be named and identified in traces.
8. **V4 and V5** require the twin (and the singly-changed instance) to compile, set up and run `test_exploit()` to a failure; a
   compile or set-up failure is not "fails to violate".
9. **V8** runs E-ALLOW on the twin run as well as on the seeded run (the C-TWIN partner run is in E-ALLOW's scope at evaluation).
10. **V9** checks the key's access modes for **every** seed (§2.2 names them for cross-contract seeds; M2 applies them to all), counts
    only value-changing, non-reverted storage writes as `written`, and **fails closed** where the prereg's condition is not mechanical:
    the cross-contract alternative "breaks a property whose statement reads state held in ≥ 2 of them" (a statement about the
    property's text) cannot be decided, so a cross-contract seed needs a state-changing interaction in its reference trace; condition
    3 is the author's statement (required non-empty, not verified); factory-created accounts cannot be named in the key and external
    libraries cannot be code units (both fail closed); `is_token` is cross-checked by a `totalSupply()`/`balanceOf(address)` probe
    and a disagreement fails closed. A test-double-mediated interaction is accepted when counted A calls a double D and, within that
    call or later, a double (later: D, after D's storage was written in A's call) calls counted B ≠ A and B's storage is written.
11. **`remappings.txt` (decided by the owner 2026-11-29: relative imports only, no remappings, E-ALLOW not changed).** E-ALLOW's `runForgeE1` drops an instance's `remappings.txt` (it keeps only the
    five compiler keys of `foundry.toml`), and every arm's tier-2 runs and V8 go through it. An instance whose sources need a
    remapping therefore cannot be compiled by any arm. The validator reports this as a V2/V12 failure. **Write every import as a
    relative path** (`./`, `../`); EX01 does so. The hash-pinned E-ALLOW module is not changed.
12. **F_ess existence for proxies and diamonds**: a function counts as existing on an account whose contract has a fallback if any
    contract created by the deployment has it; reachability by the reference test (V11) is the stronger check.
13. **Not decidable by code** (the author's responsibility, stated in the brief): that a dummy change is behaviour-preserving and of
    typical size; that a decoy looks suspicious; condition 3 of cross-contract; that comments do not reveal a seed by wording outside
    the frozen list.
