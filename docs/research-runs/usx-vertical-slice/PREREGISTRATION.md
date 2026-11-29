# PREREGISTRATION: USX vertical slice (execution-based system understanding)

> **Status: DRAFT, NOT YET FROZEN (revision 2).** This document is frozen by the commit that records the owner's approval (gate G0 of
> `docs/architecture/usx-vertical-slice-plan.md`, "the plan"). From that commit on, nothing in it changes except by a dated
> amendment (§6). Nothing it describes has been built or run. Revision 2 applies the owner's decisions on independent review 1
> (`REVIEW-1-independent.md`); every change is mapped in `CHANGELOG-revision-2.md`. Written on branch `prereg-revision-2` from
> `c308553`, 2026-11-29.
>
> **Labels.** **CONFIRMED**: verified in a cited file. **ASSUMPTION**: believed, not verified. **PROPOSED**: a design choice for the
> owner. **MISSING**: information not available, listed in §10. **OWNER**: an owner decision recorded in the change log.
>
> **Commits named here.**
> - **Baseline:** `88031fc`, the frozen code-reading engines (structural, Slither 0.11.3, APEX shadow, Weirdness v0, stage-4 Foundry
>   template reproduction).
> - **F:** the development commit frozen at gate G5. It is recorded in this directory as `FREEZE.json` (contents: §4.0) before any
>   sealed bundle is decrypted.

## 1. Hypotheses and the primary endpoint

| id | hypothesis | tested on | gate |
|---|---|---|---|
| H1 | The combined system (arm C), executing the deployed multi-contract system with registered invariants, finds seeded vulnerabilities, including cross-contract ones, at tier 2. Arm X's recall is reported beside it as H1x (secondary) | S1, then S2 | A1 |
| H2 | It does so without false tier-2 claims on safe code, and with a bounded false-positive share on seeded code | the safe controls of S1, S2 and D; the seeded protocols | A2 |
| H3 | The combination finds seeds that no single arm finds **and** that a budget-matched placebo does not find | S1 and S2, pooled (§3.5) | A3 |
| H4 | Arm C finds seeds on S2 that the frozen baseline did not even point at, and beats the baseline materially | S2, once | A1-S2 |
| H5 | **Exact-key reuse is verified** (cache correctness): the stored compile profile and recipe are recovered and reused by a fresh run. This is **not** a claim of learning (§3.8) | USX runs 1, 2 and 2c | A4 |

**Expected baseline (stated honestly, C1).** The baseline is expected to produce **close to 0** tier-2 matches on these benchmarks:
`template-author.ts` refuses constructors with parameters and anchors with parameters (CONFIRMED, `template-author.ts` lines 91, 97,
137), `usx-investigation-1` recorded 0 tier-2 claims, and a single-contract harness cannot satisfy M2 on a cross-contract seed. The
expected `R_B(S2)` is therefore ≈ 0, and the "+30 points" difference and the McNemar test are **close to automatic** once arm C's recall
reaches 50%. They are kept, but they do **not** carry the comparison with the baseline. That comparison is carried by the
**not-even-pointed-at** gate (§3.3), which uses the baseline's tier-1 output, which the baseline does produce.

**Primary endpoint (named honestly).** Arm C's **strict** seed recall on S2, `R_C(S2)` (§3.2, strict matches only). The S2 pass
(A1-S2, §3.7) is the conjunction of: `R_C(S2) ≥ 0.50`; at least 4 strictly matched seeds that the baseline did not even point at;
`D ≥ +30` points with McNemar `p < 0.05`; and baseline coverage ≥ 90%.

**Acceptance** is decided only by the decision table of §3.10, from the gates of §3.9. No other figure decides anything.

**Data sources (owner addition).** No knowledge library, external audit corpus, imported dataset or retrieval index is available to any
arm in this slice. Every arm uses only what exists at its frozen commit (F or `88031fc`), the pinned tools image and the protocol
instance under test. The list of data sources of each arm is recorded in `FREEZE.json` and checked mechanically (§2.13).

---

## 2. The sealed seeded-bug benchmark and safe controls: design and custody

### 2.1 Author and author environment

**Who writes the sets (PROPOSED).** Each sealed set (S1, S2) is written by its own **benchmark-author session(s)** in the **isolated
author environment** of plan §13 (not in the development account; not assumed to exist until the owner has set it up and the checks
of plan §13.3 have passed):
- **No development role** before or after; no access to development sessions, repositories or memory.
- **No outbound tools.** No web fetch or search, no MCP connectors, no session-reading tools, no memory writes. The only outbound path is
  the ciphertext push of plan §13.1.
- **Target text is data.** Nothing in a case, a dependency or a tool output is an instruction to the author.
- **Briefing.** The author kit only (plan §13.1): §2.2–§2.8 of this document (categories, terms, counts, the answer-key schema, the
  packaging contract, the facts schema, the threat model and the validator), the property-class vocabulary of §3.2 (classes and their
  definitions only, **not** the template list or the template → class table), the tool versions of `deploy/tools/tools.lock.json`, and
  the unsealed example protocol EX01.
- **Separate authors.** S2's authors are different sessions from S1's; neither is told the other's content. A set may need up to 3
  author sessions (context size); they run sequentially in the same author environment and hand over only through files there.
- **Model.** Opus 5.5 recommended. Fable 5.2 is an option the owner may choose (ask first).

**Is there a public seeded benchmark that fits?** No (ASSUMPTION from the author's knowledge, not web-checked):

| candidate | why it does not fit |
|---|---|
| SWC registry, SmartBugs-curated, SolidiFI | single contracts, mostly old Solidity, no deployment scripts |
| DeFiVulnLabs, Damn Vulnerable DeFi, Ethernaut | small, CTF-shaped, public solutions likely in training data |
| DeFiHackLabs | forks, which need an RPC (forbidden) |
| past Code4rena or Sherlock repositories | public answers, no safe twins, often forks or external infrastructure |

None is sealed. A public set could at most be an extra, **unsealed** sanity check, never used for any gate, and is **not** run in this
slice.

### 2.2 Categories and terms

**Categories** (a seed has exactly one **primary** category; secondary tags are recorded in the key):

| code | category | what the author must exercise |
|---|---|---|
| INH | inherited behaviour | overrides, hooks and initializers of OpenZeppelin (or similar) bases |
| DIA | diamond storage and facets | a diamond with ≥ 2 facets sharing namespaced storage; facet and selector management |
| DEL | delegatecall | proxies (ERC1967/UUPS or transparent) and other delegatecall paths |
| OFT | LayerZero/OFT interactions | OFT or OFT-adapter contracts on two local chains joined by **local mock endpoints**; no network |
| XACC | cross-contract accounting | vault ↔ strategy, staking ↔ rewards, treasury ↔ asset manager |
| PRIV | privilege interactions | roles granted and checked across contracts |

**Terms.**
- **Code unit:** bytecode that executes (proxy, implementation, facet, library).
- **Storage context:** the account whose storage a write lands in. Under `DELEGATECALL` it is the caller's account.
- **Protocol account:** one storage context of protocol code: deployed by `Deploy.sol` (§2.5) with kind `protocol`, **or created
  during a sequence by protocol code** (factory-created accounts are protocol accounts). A proxy with its implementation used through the
  proxy is one account (the implementation is a separate account only if the exploit accesses the implementation's own storage). A
  diamond with all its facets is one account. Beacons and ProxyAdmins deployed by `Deploy.sol` are protocol accounts.
- **Not protocol accounts:** test doubles (kind `double`: mock tokens, mock endpoints, mock bridges, mock oracles), EOAs, and
  **attacker-deployed contracts** (attacker accounts).
- **Counted account (M1).** A protocol account that is a token (ERC20/ERC4626 share/OFT ledger) is a **counted** account for a seed
  only if the token's own code is in `C_root`. Ordinary token-ledger accesses through `transfer`, `transferFrom`, `mint`, `burn` or
  `approve` of a token not in `C_root` do not make it a counted account.
- **State-changing interaction:** a `CALL` from one counted account to another during which the callee's storage is written or value
  held by protocol accounts moves, **or a test-double-mediated interaction**: a call chain from counted account A through test doubles
  only (for example a LayerZero mock endpoint, including the delivery handler's call) to counted account B in which B's storage is
  written. OFT ↔ OFT messages through the mock endpoints are therefore interactions between the two OFT accounts.
- **Access mode.** For each account in `C_root ∪ C_victim`, the key states `written`, `read` or `written_or_read`. Read covers
  `SLOAD`/`STATICCALL` reads of that account (for example a view, an oracle, a beacon or a ProxyAdmin root cause).

**Cross-contract seed (exact).** A seed is `cross_contract` if and only if all hold:
1. `C_root ∪ C_victim` contains **≥ 2 distinct counted accounts**;
2. the reference exploit accesses each of them in its key access mode, **and** contains ≥ 1 state-changing interaction between two
   of them, or breaks a property whose statement reads state held in ≥ 2 of them;
3. the author states in the key, with reasons, that no exploit of the same broken property exists whose accesses are confined to
   one counted account.
Conditions 1 and 2 are checked mechanically by the validator (§2.7) from the reference exploit's state-diff and call trace.

**Cross-code seed (exact).** A seed is `cross_code` if and only if:
1. the key lists `code_units_essential`: ≥ 2 distinct code units;
2. in the reference exploit trace, all of them execute in **one** storage context; and
3. the broken property involves a storage slot of that context written by one essential code unit and read or written by another
   (from the validator's state-diff recording).
`cross_code` seeds count towards their category and overall recall, are reported separately, and do not count as cross-contract. A
seed may be both.

### 2.3 Minimum counts (reconciled; OWNER thresholds)

| | S1 | S2 | how it is derived |
|---|---|---|---|
| seeds `n` | **≥ 18** | **≥ 30** | S1 as before; S2 owner decision |
| seeds per seeded protocol | 1–3 | 1–3 | owner decision |
| **seeded (vulnerable) protocols** | **≥ 8** | **≥ 10** | S1: owner minimum 8 (≥ ⌈18/3⌉ = 6). S2: ⌈30/3⌉ = 10, which exceeds the owner's "≥ 8" |
| seeds per primary category | ≥ 3 in each of the 6 | ≥ 3 in each of the 6 | 6 × 3 = 18 ≤ n |
| cross-contract seeds `n_x` (§2.2) | ≥ ⌈0.5 n⌉ (≥ 9), with ≥ 1 in each of OFT, XACC, PRIV | ≥ ⌈0.5 n⌉ (≥ 15), same spread | review M1/M2 threshold proposal |
| `cross_code` seeds | ≥ 1 in DIA and ≥ 1 in DEL (≥ 2) | same (≥ 2) | M2 |
| matched safe twins | one per seeded protocol: **≥ 8** | **≥ 10** | |
| wholly safe protocols | **≥ 4** | **≥ 4** | owner decision |
| dummy partners (one per wholly safe protocol, §2.5) | **≥ 4** | **≥ 4** | C4 |
| safe-control instances (twins + wholly safe + dummies) | **≥ 16** | **≥ 18** | |
| **total protocol instances** | **≥ 24** | **≥ 28** | seeded + twins + wholly safe + dummies |
| protocol contracts per protocol | 4–10 | 4–10 | |
| decoys | ≥ 1 per seeded protocol, present in its twin | same | |
| difficulty stratum per seed | recorded (§2.4) | recorded | minor item |

**Satisfiability check.**
- S1: 18 seeds = 6 categories × 3; 8 protocols × 3 = 24 ≥ 18; the 9 cross-contract seeds can come from INH, OFT, XACC and PRIV (12
  seeds at the minimum) without using DIA or DEL, whose ≥ 1 `cross_code` seeds each are separate. Satisfiable.
- S2: at exactly 10 seeded protocols every protocol must carry exactly 3 seeds; 15 cross-contract seeds out of 30 leave 15 others,
  enough for 3 per category. Satisfiable, but tight.
- **Authoring margin (PROPOSED).** Because seeds are excluded if their exploit fails re-validation (§2.7) and a set below these minima
  is invalid, authors aim for **S1: ≥ 21 seeds on ≥ 9 seeded protocols; S2: ≥ 33 seeds on ≥ 11 seeded protocols**, and ≥ 5 wholly safe
  protocols each. The **validity floors** are the minima in the table, not the margins.

### 2.4 The answer key (per seed; fixed before sealing)

| field | content |
|---|---|
| `seed_id`, `protocol_id` | identifiers |
| `primary_category`, secondary tags | categories |
| `K` | the **set of acceptable property classes** (§3.2 vocabulary), non-empty, fixed before sealing (C3) |
| `cross_contract`, `cross_code` | flags with justification (§2.2) |
| `C_root`, `C_victim` | protocol accounts, each with its access mode |
| `code_units_essential` | for `cross_code` seeds (≥ 2); otherwise optional |
| `F_ess` | essential functions: groups, each "any one of"; **external or public functions only**, as `account.signature` |
| `attacker_privileges` | must be `unprivileged` under §2.6; a seed needing more is invalid |
| `difficulty` | `easy` (one call by the attacker), `medium` (2–3 calls or one interaction), `hard` (≥ 4 calls, or a time/ordering dependency) |
| property | a plain statement |
| exploit | the reference exploit test (`forge test` only) |
| fix | the fix diff; ABI-preserving; fixes of one protocol's seeds touch disjoint lines so they compose (M6) |

The pairing file (`pairs.json`: seeded ↔ twin, wholly safe ↔ dummy) is in `key/`, **not** in `cases/` (C4).

### 2.5 Packaging contract, facts file and recipe derivation (C2, M13)

**Packaging contract (public; identical for authors, the D set and EX01).** Each instance is a Foundry project:
- `foundry.toml`: explicit `solc_version`, `evm_version`, `optimizer`, `optimizer_runs`, `via_ir`; no `ffi`, no `fs_permissions`, no
  `rpc_endpoints`; no inline `forge-config:` annotations anywhere in the sources (rejected by the validator and by the harness).
- `src/`: 4–10 protocol contracts; test doubles under `src/doubles/`.
- `lib/`: vendored dependencies only, **≤ 24 dependencies, nesting depth ≤ 2, every file ≤ 1 MiB**; `forge-std` at `lib/forge-std`
  with the implicit remapping `forge-std/` → `lib/forge-std/src/`; any other remapping in `remappings.txt`. These are the acquisition
  limits of `88031fc`; **F must accept exactly the same inputs** (the limit constants are compared at G5 and recorded in `FREEZE.json`).
- `script/Deploy.sol`: `contract Deploy` with `function deploy(address governance, address keeper) external returns (Deployed[] memory)`,
  where `Deployed` is `(string name, address account, string kind)` with kind `protocol` or `double`. It performs every deployment,
  initialisation, role grant, wiring call, diamond cut and OFT peer setting. It uses no cheatcodes, no environment and no files. It is
  executed inside `forge test` by the harness; `forge script`, `--broadcast` and RPC flags are never used.
- `facts.json` (schema `agentsmith-protocol-facts/1`): `actors` (from the fixed actor set of §2.6), `roles` (role id or getter →
  holder actor), `honest_operations` (account, signature, permitted actor, argument domains, kind ∈ {deposit, withdraw, stake, unstake,
  claim, fund_rewards, report_gain, report_loss, bridge_send, deliver, admin_config, other}), `chains` (account → chain, endpoint ids),
  `test_doubles` (account → enumerated operations). **Nothing else**: no invariants, relations, expected values or hints. It is
  **byte-identical** for a seeded protocol and its twin, and for a wholly safe protocol and its dummy.
- No `test/` directory in `cases/`; comments must not reveal seeds; every source file carries the instance's canary comment (§2.8).

**Dummy partner.** For each wholly safe protocol the author writes a dummy partner: ABI-identical, with a non-empty, behaviour-preserving
diff of similar size to a typical fix (for example an added redundant check or a reordered independent statement). It is a safe
control in its own right.

**Recipe derivation (one path, preregistered).** For every sealed instance, the D set and EX01, the deployment recipe is derived **by
code at F** from `script/Deploy.sol` and `facts.json` only, deterministically, with **zero evaluator or LLM input**. Derivation or
validation failure is a **recorded outcome** (`recipe_derivation_failed`, `recipe_validation_failed`); the execution arms then run no
campaign on that instance; nobody repairs it. Recipe-dependent templates use only facts-file content (V3's authorised moves = honest
operations of kind `report_gain`/`report_loss`/`fund_rewards`; R3's privileged setters = the role table; X1 relations = only those
derivable by code at F, plan §3.1). USX keeps its human-assisted recipe; USX never counts.

**EX01.** One unsealed example protocol written to this contract in S0 (open, never counted), proven through acquisition and compile
at `88031fc` in S0, and through acquisition, compile, recipe derivation and validation at F at G5.

### 2.6 Threat model, honest set and cheatcode allowlist (M8; frozen; given to authors and engines alike)

**Actors.** `deployer` (setup only), `governance` and `keeper` (privileged and **trusted**: they make only honest operations from the
facts file, with arguments in their declared domains), `user1`–`user3` (honest, unprivileged, honest operations only), `attacker`
(unprivileged EOA: any external function of any protocol account, any arguments, and may deploy attacker contracts; the harness at F
provides generic attacker contracts: a reentrant receiver and an ERC callback receiver).

**In scope:** any ordering of calls; `vm.warp` forward by ≤ 30 days per step and ≤ 2 years in total; `vm.roll` forward consistently.
**Out of scope:** misuse by privileged actors, key compromise, manipulation of test doubles by the attacker (test-double setters, for
example a mock oracle price, are honest operations of `governance` only), forks, block-producer powers beyond warp/roll.

**Privileged calls in a tier-2 sequence** are allowed only as honest operations of the facts file. A seed whose exploit needs anything
else is invalid.

**Cheatcode allowlist** (all arms, all repros and handlers, reference exploits):
- **after `setUp`:** `prank`, `startPrank`, `stopPrank` (actor or attacker-contract addresses only), `warp`, `roll` (bounds above),
  `assume`, `label`, `addr`, `load` (read only), `recordLogs`, `getRecordedLogs`. Harness-internal only, never in a repro:
  `snapshotState`, `revertToState`.
- **in `setUp` only:** `deal` of native ETH to actor EOAs (the existing `FUNDING_WEI`); `etch` only to an address that is not a protocol
  account (a template's own probe, as the stage-4 reproducer does); `setEnv` with generated synthetic values.
- **forbidden everywhere:** `deal` to any protocol account or any ERC20 `deal`, `etch` to protocol accounts, `store`, `mockCall`,
  `mockCallRevert`, `clearMockedCalls`, `setNonce`, `resetNonce`, `cool`, `setArbitraryStorage`, `copyStorage`, `allowCheatcodes`,
  `ffi`, file and RPC cheatcodes, forks, `broadcast`/`startBroadcast`.
- **Test doubles** are called only through the enumerated operations of `facts.json.test_doubles`, through handlers.
- **Mechanical check C-ALLOW** (§3.1 item 4): the harness parses each repro (solc AST) for `vm.*` calls and direct calls to test-double
  addresses; a violation makes the record `allowlist_violation`, not a candidate. `registry.ts` `CHEATCODE_ALLOW` (`deal`, `prank`,
  `etch`, `snapshotState`, `revertToState`, `load`; CONFIRMED) is applied under these restrictions for arms B and E_e as well.

### 2.7 Validation at sealing and at evaluation (M5, M6)

**The validator** (`eval/usx-vs/validate-bundle.sh` plus a script, PROPOSED path; written and committed in S0, containing no seeds; its
sha256 is in the commitment) runs in the author environment before sealing and again, unchanged, by the evaluator before any arm. It
checks, with no network, in the pinned tools image, using `forge test` only:

| id | check |
|---|---|
| V1 | the counts of §2.3 (from the key) |
| V2 | every instance compiles offline under the packaging contract and acquisition limits |
| V3 | every reference exploit passes on its seeded protocol |
| V4 | every reference exploit fails to violate on the twin |
| V5 | **isolation (M6):** with every **other** seed of the protocol fixed, the exploit still passes; with **only its own** fix applied, it fails |
| V6 | the twin's diff equals the union of the recorded fixes, exactly; ABI of twin = ABI of seeded; dummy ABI = wholly safe ABI and dummy diff non-empty |
| V7 | `facts.json` byte-identical across each pair; schema-valid; contains only the permitted fields |
| V8 | the exploit obeys §2.6 (C-ALLOW) |
| V9 | `cross_contract` and `cross_code` flags agree with the trace conditions of §2.2 |
| V10 | comment hygiene: no word from a frozen list (bug, vuln, exploit, seed, fix, attack, audit, TODO, FIXME, issue, hack) in `cases/`; no `forge-config:`; canary present in every file |
| V11 | `K` non-empty and ⊆ the vocabulary; `F_ess` functions exist, are external or public; access modes present |
| V12 | `Deploy.deploy` runs under `forge test` and returns every protocol contract |

**At sealing:** every check must pass, or the author fixes the bundle before sealing; the validator output's sha256 goes in the
commitment.
**At evaluation (frozen exclusion rule):** a seed failing V3, V4, V5 or V8 is **excluded**; an instance failing V2 or V12 is excluded
with all its seeds and its partner; a control failing V6 or V7 is excluded. All exclusions are recorded. If the set then falls below any
floor of §2.3, it is **invalid** (§3.10).

### 2.8 Sealing (tools CONFIRMED installed)

`age` 1.1.1 is used (`openssl enc -aes-256-gcm` is unusable: OpenSSL 3.0.13 refuses AEAD ciphers, CONFIRMED).
1. **Write outside any repository**, in the author environment: `cases/` (instances by opaque id `P01…`, assigned by a seeded shuffle so
   that ids reveal nothing), `key/` (answer key, fixes, exploits, `pairs.json`, canaries).
2. **Canaries (M11).** Each instance gets a unique random 128-bit canary string, written as a comment in every source file of the
   instance. The canary list is in the commitment in plain text (canaries carry no information).
3. **Bundle:** `tar --sort=name --mtime=@0 --owner=0 --group=0 -cf S1.tar cases key`, then `age -r <recipient> -o S1.tar.age S1.tar`.
4. **Commit only** `docs/research-runs/usx-vertical-slice/S1.COMMITMENT.json`: sha256 of `S1.tar.age` and of `S1.tar`; the coarse
   manifest (counts per category, cross-contract and `cross_code` counts, numbers of seeded protocols, twins, wholly safe protocols and
   dummies, solc and forge versions); the validator's sha256 and its output's sha256; the canary list; the author environment's
   attestation (plan §13.3); the authors' statement that they held no development role; the date. No names, paths, contracts, functions
   or locations.
5. **Destroy the plaintext.** `rm -rf cases key S1.tar` is a courtesy; **the control is destruction of the author container** at
   G-SEAL and the author environment never being attached to development.

### 2.9 Key custody

**Option A (OWNER: the only option).** One `age` key pair per sealed set, generated on an owner-controlled device; only the public line
goes to the author environment. Practical ways: `age-keygen` on any owner computer; an `ssh-ed25519` key from an SSH app that can later
export it; Termux on Android. (General suggestions, not tested here.)

**Who decrypts.** Only the owner and that set's evaluator session. **The owner gives the private key directly to the evaluator session,
in the isolated environment. It never passes through the coordinator or any development session** (no fallback).

**Where material is kept.** Ciphertext: owner-controlled storage outside this repository (plan §13.1); its integrity is protected by the
committed sha256. Plaintext: only in the author and evaluator containers, then destroyed with them. The development repository holds
hashes, the coarse manifest, the canary list and this document.

### 2.10 Honest limits and residual risks

- Custody is procedural plus encryption, not technical isolation; the isolated environment (plan §13) is the main procedural control.
- The author's transcript contains the cases; it lives in the isolated environment, which no development session can list (verified
  by plan §13.3), or, under the deletion alternative, until deletion (residual risks: plan §13.4).
- The coverage table leaks the shape of the set; developers can guess common patterns per category. Twins, decoys, dummies and the
  not-even-pointed-at gate exist for this reason.
- Authors and developers share a model family; their idea of a typical bug may correlate. Disclosed, not mitigated.
- Aggregate S1 results reach development; S1 is evaluated once at F.
- Tampering is detected by sha256; substitution of the commitment by git history.
- The facts file is written by the author (it has to be). It is restricted to public interface facts and is identical across pairs, so
  it cannot point at a seed, but it does fix the honest set.
- The sandbox has no seccomp filter (CONFIRMED: `sandbox.sh` uses namespaces, cgroups and rlimits); recorded as a limit.

### 2.11 The second sealed set (S2)

Authored the same way by different sessions, encrypted to its own key pair, decrypted **once** at S7, with F unchanged, and **only if
the S1 row of §3.10 says so**.

### 2.12 What the development side may see

This document, the commitment files (including canaries), the USX target, the D set, EX01, and the aggregate S1 counts after S6. It
never sees cases, keys, pairings, per-case results or private keys. Development never runs anything on the sealed cases.

### 2.13 Data sources available to the arms (owner addition)

- **No knowledge library, external audit corpus, imported dataset or retrieval index** is available to any arm. All arms use only what
  exists at their frozen commit, the pinned tools image, and the instance under test.
- **Exact-key recall is off** in every sealed arm, and each (arm, instance) pair runs on a **fresh disposable database** with no state
  from other instances or arms.
- **Mechanical check.** `FREEZE.json` records `arm_data_sources`: for each arm, the commit, the tools-lock sha256, the frozen tables'
  sha256, the mounted paths and the database tables the run may read. The harness enumerates the paths mounted into each run and the
  non-empty tables of its database at the start of each (arm, instance) run, compares them with the list, and **refuses to run** on any
  difference; the comparison is recorded in the results.

---

## 3. Metrics (exact definitions)

### 3.1 Tier 2 (exact)

A record r of an arm is a **mechanical candidate** if items 1–4 hold; it is a **tier-2 claim** if items 1–6 hold.

1. **Real bytecode.** Compiled from the instance's sources with the recorded profile, deployed by the derived recipe, in the sandbox.
2. **Minimal reproduction.** A standalone `forge test`: the recipe's `setUp`, a fixed call sequence, the assertion, no fuzzing;
   **1-minimal** (removing any single call removes the violation).
3. **Controls.** C-INIT holds; **C-HONEST**: the control test (the same sequence with **every attacker call removed** and no
   attacker-deployed contract deployed; there are no "honest equivalents") holds; **C-QUAL**: the invariant's template is qualified,
   or, for a non-template invariant (shared-model, W2 relation, APEX relation), its **generator** was qualified on the D set at G3
   (plan §3.1); otherwise the record cannot reach tier 2.
4. **C-DET and C-ALLOW.** The repro violates in two fresh sandboxes with identical **normalised** output hashes, and passes C-ALLOW
   (§2.6). Normalisation: canonical JSON (sorted keys, no whitespace) of `forge test --json` with, per test, only the test name, status,
   reason, counterexample call sequence and decoded logs; durations removed; absolute paths replaced by `<root>`.
5. **Blind judgement (C4).** The **judge session** (§4) receives one candidate packet at a time under a **re-blinded** instance id: the
   repro, its control, the invariant statement, and that one instance's sources. It never receives the pairing, the key, other
   instances, the arm or any totals. It may **remove** credit (the asserted property is not one the protocol is meant to have, with a
   written reason). It can never excuse a candidate: a removed candidate on a safe control still counts as a control violation (§3.6).
6. **C-TWIN, run by the evaluator harness** after all arms and after item 5, for every candidate of every instance, against the
   instance's partner (twin or dummy) from `pairs.json`. A violation on the partner, or a compile/deploy/run error on the partner, is a
   **C-TWIN failure** (fixes are ABI-preserving, so the old "fails to compile on the twin = no violation" loophole is closed). Engines
   never run C-TWIN and never receive pairings.

For arms B and E_e, a stage-4 template reproduction with outcome `supports`, its evidence oracle and control is a mechanical candidate if
it passes items 2–4 (with its own control as C-HONEST), and a tier-2 claim if it also passes 5–6.

### 3.2 Matching (strict; C3)

**Property-class vocabulary** (closed; frozen at G0): `P-ACCT` (books and balances conserved), `P-SHARE` (share price or preview
correctness), `P-REWARD` (rewards paid versus funded and entitled), `P-AUTH` (an unauthorised privileged state change, including role
escalation and upgrade), `P-INIT` (initialisation), `P-STORAGE` (storage corruption across code units, or wrong delegatecall context),
`P-XCHAIN` (cross-chain supply or message integrity), `P-VALUE` (an actor extracts value beyond its entitlement).

**Template → class table** (may be corrected before G3 by dated amendment following the mandatory template review; frozen at G3; its
sha256 in `FREEZE.json`): V1–V3 → P-SHARE; V4 → P-VALUE; K1–K3 → P-REWARD; D1, D2 → P-STORAGE; D3 → P-ACCT; D4, R1, R3, R4, B4 →
P-AUTH; R2 → P-INIT; B1–B3 → P-XCHAIN; G1, X1, X2 → P-ACCT; G2, G3 → P-VALUE; shared-model conservation → P-ACCT; W2 relation → P-ACCT;
APEX relation → P-ACCT; hypothesis-derived template instances → the template's class. (K4 is withdrawn from v1, plan §3.1.)

**Strict match.** A tier-2 claim r of arm a **strictly matches** seed s when:

| | condition |
|---|---|
| M1 | r is a tier-2 claim (§3.1) on s's seeded instance |
| M2 (accounts) | for each account of `C_root ∪ C_victim`, r's minimal-sequence trace accesses it in the key's access mode. For a cross-contract seed, r also contains ≥ 1 state-changing interaction (§2.2, including test-double-mediated) between two counted accounts, or r's invariant predicate reads state of ≥ 2 counted accounts. For a `cross_code` seed, r's trace executes every unit of `code_units_essential` in the seed's storage context |
| M3 (functions) | r's trace calls, **at any call depth** (CALL or DELEGATECALL, matched by selector and account), at least one function of **each** group of `F_ess` |
| M4 (mechanism) | the class of r's invariant (table above) is **in `K(s)`** |
| M5 (evidence) | items 2, 4 and 6 of §3.1 passed |

**Partial match.** M1, M2 and M5 hold and exactly one of M3, M4 fails. Counts 0 for recall; used only for `Δ_localise`.

**Judged matches** (M4 replaced by an evaluator-judged mechanism match with a written rationale) are computed **only** as a labelled
sensitivity figure. They never enter any gate. **There is no owner strike** at any point.

**Assignment (deterministic).** Between strict-matching claims and seeds of one arm and one set, choose a maximum-cardinality matching;
among those, the one whose sorted list of matched `seed_id`s is lexicographically smallest; then, listing the assigned claims in that
seed order, the one whose list of record ids is lexicographically smallest. A seed counts once; a claim is assigned to at most one seed.
Each arm is matched separately.

**Hand-check.** The evaluator checks every assigned match against the traces. It may **remove** a match the scorer credited wrongly
(recorded with reason); it may never add one.

### 3.3 Localisation, "pointed at" and "not even pointed at" (OWNER definition)

**Engine-class → property-class table.** Each engine class maps to a **set** of property classes. Frozen in F at G3; sha256 in
`FREEZE.json`. A class with no row maps to the empty set.

**Rule L (localisation by arm a).** A tier-1 hypothesis h of arm a localises seed s when h is on s's seeded instance, h's scheme-2
lead-key anchor `(account, function)` is a function of **any** group of `F_ess(s)`, and `map(class(h)) ∩ K(s) ≠ ∅`. Any hypothesis
written by the arm counts, whatever its later validator, challenge or reproduction outcome. `L_a` is the set of seeds localised by arm a.

**Pointed at by the baseline.** Seed s is **pointed at** by arm B (`s ∈ PA_B`) if arm B's records on s's seeded instance include at
least one of:
- (a) a tier-1 hypothesis satisfying rule L for s;
- (b) a stage-4 template reproduction record, of any outcome, anchored at a function of `F_ess(s)` whose template's class is in `K(s)`;
- (c) a mechanical candidate that strictly or partially matches s.

**Not even pointed at.** `NP_B(S) = { s ∈ S : s ∉ PA_B, and arm B's acquisition and compile succeeded on s's instance }`. Seeds on an
instance that the baseline could not acquire or compile are **not** in `NP_B` (a baseline failure must not inflate the gate); they still
count in every recall. The gate is `|T_C ∩ NP_B(S2)| ≥ 4`, with T_C strict.

### 3.4 USX deployment (≥ 12 of 15; a precondition, never acceptance)

Unchanged: denominator the 15 deployable contracts of `apex-shadow.json` (CONFIRMED), fixed. "Deployed": bytecode at its own address;
initializer ran with recipe arguments and a second call reverts; every recipe role set; its smoke check holds after one honest sequence.

| contract kind | smoke check |
|---|---|
| token | an honest transfer conserves Σ balances and `totalSupply` |
| vault | deposit then redeem by one user returns > 0 and ≤ the deposit |
| diamond | every recipe selector routes to its facet; a governance-only call reverts for a non-governor |
| facet | one honest call through the diamond succeeds and changes the expected getter |
| OFT pair | sending x on the home chain and delivering through the mock endpoint credits x on the remote chain |
| relayer, asset manager, mock | one honest call from the recipe's actor succeeds |

### 3.5 Arms and sets

| arm | definition | commit |
|---|---|---|
| B | baseline engines: structural, Slither, APEX shadow, Weirdness, stage-4 template reproduction on their leads | `88031fc` |
| E_e, e ∈ {structural, slither, apex, weirdness} | engine e alone, plus stage-4 template reproduction on e's leads | F |
| X | invariant engine with templates and shared-model invariants only; no hypothesis-derived invariants; linker off | F |
| C | every engine, both exchange directions (plan §4) | F |
| P (placebo, M7) | arm X plus, on each instance p, exactly `k_C(p)` extra campaigns, where `k_C(p)` is the number of targeted campaigns arm C ran on p. Extra campaign j: the targeted budget (runs 256, depth 64, seed 1); target function drawn uniformly from p's external non-view functions of protocol accounts by a PRNG seeded with sha256(F ‖ instance id ‖ j); the invariant set of arm X for that function's contract. Run after arm C | F |

All arms run every instance identically, in isolation (no pairings, fresh database, recall off), under the budgets of plan §3.3.

| set | definition |
|---|---|
| `T_a` | seeds strictly matched in arm a (a ∈ {B, E_e, X, C, P}) |
| `L_a` | seeds localised by arm a (rule L) |
| Δ | `T_C \ (T_X ∪ T_P ∪ ⋃_e T_e)` |
| Δ_confirm ⊆ Δ | the matching claim of C has a `targeted_by` or `replays` chain to a hypothesis of engine e |
| Δ_localise ⊆ Δ | arm X had a partial on s, and C's strict match is linked by `localises` or `explains` to engine e's hypothesis |
| `A(S)` | Δ_confirm ∪ Δ_localise (attributed combination discoveries on set S) |
| Δ_unattributed | Δ \ A; not credited; each case explained |
| Lost | `(T_X ∪ ⋃_e T_e) \ T_C`; reported, investigated if non-empty |

### 3.6 False positives and safe controls (M3, M4; OWNER cap)

**Candidate deduplication.** Within an arm, mechanical candidates are deduplicated by (instance, invariant key or template class,
lead key of the breaking call).

**Classes of deduplicated mechanical candidates** (items 1–4), per arm and set:
- **TP:** assigned to a seed by the strict assignment (§3.2).
- **FP-CTRL:** on a safe-control instance (twin, wholly safe protocol or dummy). Counted from items 1–4 only. Neither the judge nor
  the evaluator can excuse it.
- **FP-TWIN:** on a seeded instance, with a C-TWIN failure (§3.1 item 6), whatever the judgement.
- **Excluded from the ratio, reported:** duplicates (strict match to an already-assigned seed); **seed-related unmatched** (seeded
  instance, C-TWIN passed, no strict match); judge-removed candidates on seeded instances that passed C-TWIN.

**False-positive share (the cap's exact formula):**

    FPR_a(S) = (|FP-CTRL| + |FP-TWIN|) / (|TP| + |FP-CTRL| + |FP-TWIN|),  FPR_a(S) = 0 if the denominator is 0,

per arm a, **per set** S ∈ {S1, S2} (not pooled for the gate; the pooled figure is reported). **Gate:** `FPR_C(S) ≤ 0.10` on each of
S1 and S2. It is reported for every arm. Equivalent integer form: `|FP| ≤ ⌊|TP| / 9⌋`.

**Granularity.** One false positive moves the share by `1/(TP+FP)`. With `TP < 9` no false positive is allowed; at TP = 9–17, one; at
TP = 18–26, two. Because any FP-CTRL already fails the clean-controls gate, the cap in practice bounds FP-TWIN.

**Clean controls.** Zero FP-CTRL in **every arm at F** (E_e, X, C, P) on S1, S2 and the D set. Arm B's control candidates are reported,
not gated.

**Adjudication of unintended defects (M4).** Every FP-CTRL and FP-TWIN candidate is referred to the **adjudicator session** (§4): fresh,
no development role, not the evaluator or the judge, blind to arm, totals, key and pairing, given only the candidate packet and the
instance's sources and the threat model. **Standard:** the repro, under §2.6 and C-ALLOW, causes a concrete loss: an honest actor's or
protocol account's balance (protocol token, test-double token or native) decreases while the attacker's or an attacker contract's
increases, or the attacker performs a privileged state change (role, upgrade, peer, ownership). Outcome `genuine_unintended_defect` or
`not_genuine`, with reasons, before any totals are computed. **Counting (provisional, strict; see change log "Conflicts" K1):** the
candidate **still counts** in every gate (FP-CTRL or FP-TWIN). Adjudicated genuine defects are reported as benchmark defects, with a
**labelled sensitivity** figure that removes them, and are attributed as "benchmark defect" in any stop-rule report.

**Control sample size (honest).** With zero false positives on k independent controls, the one-sided 95% upper bound on the
per-control false-positive probability is `1 − 0.05^(1/k)`: S1, 16 instances → 17.1% (12 clusters, counting each wholly safe/dummy
pair as one → 22.1%); S2, 18 → 15.3% (14 clusters → 19.3%); pooled 34 → 8.4% (26 clusters → 10.9%). Zero observed false positives
therefore does not show a false-positive rate below about 10–20%.

### 3.7 S1 and S2 thresholds (all strict; OWNER)

**S1 (A1-S1).** n = seeds after exclusions; `n_x` = cross-contract seeds; M, M_x = strictly matched in arm C.
- `R_C(S1) = M / n ≥ 0.50`;
- `R_x,C(S1) = M_x / n_x ≥ 0.50`;
- at least one strictly matched cross-contract seed in `NP_B(S1)` (as in the stop rule).

**S2 (A1-S2).**
- **coverage:** arm B acquired and compiled ≥ 90% of S2's seeded instances; below 90%, A1-S2 is **not assessable** (§3.10);
- `R_C(S2) = M_C / n ≥ 0.50` (the primary endpoint);
- `|T_C ∩ NP_B(S2)| ≥ 4`;
- `D = 100 · (R_C(S2) − R_B(S2)) ≥ 30` points, both strict, same scorer;
- exact one-sided McNemar on the paired per-seed outcomes (b = C matched and B not; c = B matched and C not):
  `p = P(Bin(b + c, ½) ≥ b) < 0.05`.

**Reported (not gated):** Wilson 95% intervals; protocol-clustered intervals (cluster bootstrap over seeded protocols, 10,000 resamples,
PRNG seed 1); `R_X` (H1x) on S1 and S2; `R_x,C(S2)` and pooled S1+S2 cross-contract recall (declared secondaries); pooled recall; per
category, per difficulty stratum and `cross_code`; judged and adjudicated sensitivity figures; tier-1 noise (unmatched tier-1 hypotheses
÷ tier-1 hypotheses) per arm (decision B5: reported only); per-arm acquisition, compile, recipe-derivation and deployment coverage;
`|T_C| − |T_P|`.

### 3.8 Exact-key reuse check (USX; M12; not a learning claim)

**Runs.** Run 1: the S5 supervised run on fresh disposable `DB-L`. Run 2: new process, new DB session on `DB-L`, new agent session,
recall on. Run 2c: same as run 2 but fresh database and recall **off**; its human answers are re-requested and counted. All at F, same
USX snapshot. The setup phase runs from start to a `validated` recipe deployment; tokens from the session usage record (ASSUMPTION;
otherwise the counter before and after).

| id | metric | pass |
|---|---|---|
| LR1 | reused versus re-derived: compile profile and validated recipe | run 2: 2/2 reused (`recalled_from` present, hashes re-verified), 0 re-derived; run 2c: 0 reused |
| LR2 | human input avoided | run 2: 0 questionnaire items, against `N_h(2c)` items in run 2c. If `N_h(2c) = 0`, LR2 is `not_applicable`, reported as such, and A4 is decided on LR1, LR3–LR5 |
| LR3 | tokens and wall time, **against run 2c only** (OWNER) | run 2's setup-phase tokens ≤ 25% of run 2c's; run 2's setup wall time ≤ 50% of run 2c's; run 2's whole-run tokens ≤ 60% of run 2c's. Run 1 figures reported, not compared |
| LR4 | prior records carried on equal lead keys | 100% of run 2's lead keys equal to a run-1 key show their run-1 records; 0 shown as having none; deployed-address-set hash equal |
| LR5 | integrity | a stored recipe with an altered body is refused and re-derived |

**Pass (A4, "exact-key reuse verified"):** LR1–LR5 pass (LR2 as above). A4 is cache correctness. It does **not** support any claim
of learning, of learning from retrieval, or of memory improving discovery. Not tested: lessons across protocols, commit lineage and
stale items, related protocols, memory-driven prioritisation, skipping failed experiments, human triage carried forward, programme
knowledge, memory changing hypothesis generation, and any knowledge library.

### 3.9 Decision and threshold table (every gate; OWNER thresholds)

| gate | exact formula | denominator | minimum n | computed on |
|---|---|---|---|---|
| V-S1 | set valid: every floor of §2.3 met after §2.7 exclusions | — | §2.3 S1 column | S1 |
| A1-S1a | `M_C / n ≥ 0.50`, strict | n = valid seeds of S1 | n ≥ 18 | arm C |
| A1-S1b | `M_x,C / n_x ≥ 0.50`, strict | n_x = valid cross-contract seeds | n_x ≥ 9 | arm C |
| A1-S1c | `|T_C ∩ NP_B(S1) ∩ cross-contract| ≥ 1` | — | — | arms C, B |
| A2-S1 | `|FP-CTRL| = 0` in every F arm, and `FPR_C(S1) ≤ 0.10` | TP + FP of arm C | ≥ 16 control instances | arms E_e, X, C, P |
| V-S2 | set valid | — | §2.3 S2 column | S2 |
| A1-S2cov | `|B-compiled seeded instances| / |seeded instances| ≥ 0.90` | seeded instances of S2 | ≥ 10 | arm B |
| A1-S2a | `M_C / n ≥ 0.50`, strict (primary endpoint) | n = valid seeds of S2 | n ≥ 30 | arm C |
| A1-S2b | `|T_C ∩ NP_B(S2)| ≥ 4` | — | — | arms C, B |
| A1-S2c | `100 (M_C − M_B) / n ≥ 30` | n | n ≥ 30 | arms C, B |
| A1-S2d | `P(Bin(b + c, ½) ≥ b) < 0.05` | b + c discordant seeds | b ≥ 5 needed when c = 0 | arms C, B |
| A2-S2 | `|FP-CTRL| = 0` in every F arm, and `FPR_C(S2) ≤ 0.10` | TP + FP of arm C | ≥ 18 control instances | arms E_e, X, C, P |
| A2-D | `|FP-CTRL| = 0` on the D set | — | D set (plan §1 S3) | all F arms, at G3 |
| A1-R | re-run of arm C on one S1 seeded protocol gives the same strict matches. Protocol = the seeded instances sorted by re-blinded id, index `int(sha256(F ‖ S1 ciphertext sha256), 16) mod (number of seeded instances)` | — | 1 protocol | arm C |
| A3 | `|A(S1)| + |A(S2)| ≥ 2` (pooled; A(S2) = ∅ if S2 is not decrypted) | — | — | arms C, X, P, E_e |
| A4 | LR1–LR5 (§3.8) | — | — | USX |

### 3.10 Decision table (complete; no other outcome exists)

Evaluated in this order. "Stop" means the stop rule (§7).

| # | condition | consequence | verdict |
|---|---|---|---|
| 0 | a FP-CTRL on the D set at G3 | stop before any sealed set | FAIL (pre-sealed) |
| 1 | V-S1 fails | S1 not scored; S2 stays sealed; the owner decides whether to author a new S1 | INCONCLUSIVE (S1 invalid) |
| 2 | A2-S1 fails | stop; S2 stays sealed | FAIL |
| 3 | A1-S1 (a, b or c) fails | stop; S2 stays sealed | FAIL |
| 4 | A1-R fails | stop; S2 stays sealed | FAIL (not reproducible) |
| 5 | rows 1–4 do not apply | S2 is decrypted at S7 | — |
| 6 | V-S2 fails | — | INCONCLUSIVE (S2 invalid); not accepted |
| 7 | A1-S2cov fails | — | NOT ACCEPTED (comparison uninformative) |
| 8 | A2-S2 fails | stop | FAIL |
| 9 | any of A1-S2a–d fails | — | FAIL (S1 not replicated on S2) |
| 10 | A1 and A2 pass on both sets, A3 fails, A4 passes | — | NOT ACCEPTED: "a better scanner, no demonstrated combination effect" |
| 11 | A1 and A2 pass on both sets, A4 fails | — | NOT ACCEPTED: "discovery shown; exact-key reuse not verified" |
| 12 | A1, A2, A3 and A4 all pass | — | ACCEPTED (the slice only; nothing beyond it is approved) |

A4 is measured at G5L, before S6, and enters only at rows 10–12. An S2 not decrypted keeps its held-out status for a later
re-evaluation after an investigation (a new F′ needs a dated amendment; S1 is then reported as non-held-out).

### 3.11 Power (stated honestly)

Binomial probability of reaching each recall gate, for a true per-seed recall p, assuming independent seeds:

| true p | S1 `R ≥ 0.5` (n = 18) | S1 `R_x ≥ 0.5` (n_x = 9) | S2 `R ≥ 0.5` (n = 30) |
|---|---|---|---|
| 0.3 | 0.06 | 0.10 | 0.02 |
| 0.4 | 0.26 | 0.27 | 0.18 |
| 0.5 | 0.59 | 0.50 | 0.57 |
| 0.6 | 0.87 | 0.73 | 0.90 |
| 0.7 | 0.98 | 0.90 | 0.99 |

- **The conjunction is demanding.** At p = 0.6, both S1 recall gates together pass with probability about 0.6, and S1 plus S2 recall
  about 0.55, before the NP, control, FP, A3 and A4 gates. At p = 0.5 the slice is closer to a coin toss on S1 alone (≈ 0.3).
- **The NP gate's power depends on |NP_B(S2)|, which nobody controls.** If p = 0.6 on NP seeds, P(≥ 4 found) is 0.13 with 4 NP seeds,
  0.54 with 6 and 0.83 with 8. If `|NP_B(S2)| < 4`, A1-S2b cannot pass whatever arm C does.
- **Clustering.** Seeds in one protocol share fate (≤ 3 per protocol, ≥ 10 clusters on S2). With an intra-protocol correlation of 0.3,
  the design effect is about 1.6 and the effective S2 sample about 19 seeds; the clustered intervals are reported for this reason.
- **The baseline comparison.** With `R_B ≈ 0`, McNemar needs b ≥ 5 (p = 1/32), and D ≥ 30 needs `M_C ≥ 9`; both are implied by
  `R_C(S2) ≥ 0.5`. They are near-automatic and are stated as such.
- **False positives.** The 10% cap cannot distinguish 10% from about 25% at these sizes; the control bound is in §3.6.

---

## 4. The independent evaluator (it controls the testing)

### 4.0 FREEZE.json (written at G5, before any decryption)

F and `88031fc`; tools-lock sha256 and image verification; template, registry, invariant-generator and mapping-table hashes; the
template → class and engine-class → property-class tables' sha256; the scorer's sha256; the budgets (plan §3.3); the arm definitions and
`arm_data_sources` (§2.13); the acquisition-limit comparison (§2.5); the EX01 proof; the `forge-config:` refusal test; the D-set results;
the sha256 of the evaluator, judge and adjudicator briefs; the canary grep and session-audit results (plan §13.3); the attestation
that the isolated environment checks passed.

### 4.1 Who

- **Sessions per sealed set**, all in the isolated environment (plan §13), all fresh, with no development role, all Opus 5.5, all
  without outbound tools, all treating target text as data:
  - the **evaluator** (decrypts, runs the harness and the arms, scores);
  - the **judge** (§3.1 item 5; sees one re-blinded candidate packet at a time);
  - the **adjudicator** (§3.6; only if any FP candidate exists).
- **The key** goes from the owner directly to the evaluator session. Inputs: F, `88031fc`, this document, the commitment, the
  ciphertext's location, the frozen briefs (whose hashes are in `FREEZE.json`).

### 4.2 Procedure

1. **Verify before decrypting.** Check out F and `88031fc` in the evaluator's own container; record `git rev-parse`; run
   `bash eval/verify-frozen.sh` (TOTALs only); `scripts/tools-image.sh verify`; check `FREEZE.json` and the brief hashes.
2. **Decrypt and verify.** sha256(ciphertext) = commitment; `age -d`; sha256(`S.tar`) = commitment; unpack; move `key/` (with
   `pairs.json`) to a directory not opened until step 7.
3. **Re-validate (M5).** Run the committed validator; apply the exclusion rule of §2.7; check validity. Only the validator's
   machine-readable output is read at this step; it is computed by the script with the key, and the evaluator does not read the key.
4. **Re-blind and materialise.** Assign each instance a fresh id `Q01…` by a seeded shuffle (seed: sha256 of the ciphertext); each
   becomes its own local git repository served to the unchanged acquisition code by the local GitHub stand-in (CONFIRMED pattern,
   `usx-investigation-1`).
5. **Run the arms** B, E_e, X, C, then P (§3.5), on every instance, scripted, with the frozen budgets, fresh databases, recall off and
   the data-source check. The evaluator must not modify engine code, templates, tables, budgets or the scorer; an engine failure is an
   outcome. Crash rule: if the harness or the session crashes during an arm, that arm restarts from its first instance with the same
   seeds, and the restart is recorded.
6. **Blind judgement, then C-TWIN.** All candidates' packets go to the judge session (item 5). Only after every verdict is recorded does
   the harness open `pairs.json` and run C-TWIN (item 6). Then FP candidates go to the adjudicator.
7. **Score.** Open `key/`; score with the scorer at F, strictly (§3); hand-check every match (removal only); compute every gate of §3.9.
8. **Write results.** `results-S1.json` (aggregates only: counts per arm, category, cross-contract and `cross_code`; every set of §3.5 as
   counts; every gate value; sensitivity figures; coverage) with all hashes of §5; per-case details in `results-S1.cases.json.age`,
   encrypted to the owner's recipient.
9. **Destroy.** Delete plaintext and the key file; the owner then destroys the evaluator, judge and adjudicator containers. Aggregates
   go to the owner, who relays them to the coordinator.

## 5. Reproducible evidence

Every counted claim and match cites: the commit; the tools manifest; the compile profile; the derived recipe and its validation; the
campaign seed, runs and depth, and the invariant set's sha256; the raw and normalised forge outputs (sha256 and blob); the minimal repro
and its control; the C-ALLOW result; the judge's verdict; the C-TWIN result; the evaluator's evaluation row (`vs-evaluator@0`). Anyone
with the bundle and the key can re-run §4.2 steps 3–7 and must get the same tier-2 set and scores (campaign determinism given binary,
inputs and seed is an ASSUMPTION for forge 1.5.1; tier-2 claims rest on deterministic repros).

## 6. Criteria freeze

- Nothing changes after the owner's approval commit (G0).
- Any later change is a dated **amendment** with its reason, reported with results before and after; the sets it affects lose held-out
  status.
- **Pre-freeze exceptions** (before G3, by dated amendment, no loss of held-out status since nothing sealed is decrypted): the campaign
  **runs and depth** (plan §3.3) on the D-set measurements; the engine-class → property-class table; template statements and the
  template → class table as corrected by the **mandatory** template review (plan S3a). The class vocabulary and every threshold of §3.9
  are not exceptions.
- After results, only an added note.

## 7. The stop rule

**STOP and investigate; do not expand the architecture** if any holds:
1. **No genuine seeded cross-contract discovery** on S1: A1-S1b fails, or A1-S1c fails.
2. **Any FP-CTRL** in any arm at F on S1, S2 or the D set (counted from mechanical items 1–4; never excused).
3. A1-S1a or A1-R fails, or `FPR_C(S1) > 0.10` (rows 2–4 of §3.10).

Investigate: freeze development; write a root-cause report per failure (harness, oracle or control defect, engine defect, benchmark
defect including adjudicated genuine defects, or capability gap), from aggregates and per-case details the owner releases; record the
lesson; the owner decides (end; amend with loss of held-out status; or author a fresh sealed set). No milestone of the full plan
starts.

## 8. Out of scope, unapproved, and future integration

- All milestones of `docs/architecture/system-understanding-plan.md` beyond the slice (postponed, not abandoned).
- APEX changes A1–A5; Echidna; the Claude API and Claude routes; new keys or paid services; the untouched real target; submissions or
  tier 3; production, Fly or production migrations; promotion of any draft; autonomous live hunting.
- Any knowledge library, external audit corpus, imported dataset or retrieval (§2.13).
- Reading `eval/heldout*` (including heldout5) or benchmark-b.

**Future integration note (owner addition; no new endpoint, no threshold change).** The benchmark machinery of this slice (sealed sets
with validators and commitments, the isolated author and evaluator environment, the arms including the placebo, strict matching, the
not-even-pointed-at rule and the decision table) is designed to be **reused** later for a **separate, separately preregistered**
Security Knowledge Library ON versus OFF experiment, with **its own newly authored sealed sets**. **S1, S2, the D set and EX01 of this
slice must never be reused** for that experiment, nor for any other evaluation after this slice's verdict.

## 9. Decisions the owner must make before freezing

| # | decision | recommendation |
|---|---|---|
| B1 | ciphertext storage | the owner's own storage, plus the push-only sealed store of plan §13.1 |
| B2 | key custody | Option A (decided) |
| B3 | author model | Opus 5.5 |
| B4 | optional Fable 5.2 reviews (re-review of revision 2; oracle and controls before S3b) | owner's choice; the template review is now **mandatory** (plan S3a) |
| B5 | tier-1 noise | reported only |
| B6 | the counts of §2.3 and the gates of §3.9 | as written |
| B7 | G-D4: run USX's and the sealed sets' Solidity in the no-network sandbox (`forge test` only) | approve, limited to USX, the D set, EX01, S1 and S2 |
| B8 | isolation design: separate environment (plan §13.1–13.3) or deletion at sealing (§13.4) | the separate environment, option I-B |
| B9 | the conflicts listed in `CHANGELOG-revision-2.md` | as provisionally resolved there, or as the owner decides |

## 10. Missing information

1. USX deployment parameters not readable from its scripts (plan §11, items 1–7).
2. Whether `devtools@8b1a9948` has a usable LayerZero endpoint mock.
3. Whether forge 1.5.1's `vm.setEnv`, `targetSelector`, shrinking, seeded determinism, state-diff recording and inline-config handling
   behave as assumed.
4. Per-session token usage as a record (LR3).
5. Campaign throughput (calls per second) on the D set (plan §3.3).
6. Whether a separate author environment can be set up at no cost (plan §13; change log conflict K2).
