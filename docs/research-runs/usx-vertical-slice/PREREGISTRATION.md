# PREREGISTRATION: USX vertical slice (execution-based system understanding)

> **G0 APPROVED by the owner on 2026-11-29** ("Approve the G0 sheet as written."; record and content hashes in `G0-APPROVAL.md`;
> approved commit `40b524d`). **Takes effect only when the author VM passes G-ISO.** Authorises no authoring, key generation, sealing,
> VM creation or spend. From the approval record on, this document changes only by dated amendment (§6).

> **Status: DRAFT, NOT YET FROZEN (revision 4).** This document is frozen by the commit that records the owner's approval (gate G0 of
> `docs/architecture/usx-vertical-slice-plan.md`, "the plan"). From that commit on, nothing in it changes except by a dated
> amendment (§6). Nothing it describes has been built or run. Revision 2 applied the owner's decisions on independent review 1
> (`REVIEW-1-independent.md`; `CHANGELOG-revision-2.md`). Revision 3 applies the owner's decisions on conflicts K1–K9, the strict
> test-command allowlist and its enforcement design (§2.6, Appendix A), the FDP and FPR_ctrl measures (§3.6) and the isolation
> analysis (`ISOLATION-OPTIONS.md`); every change is mapped in `CHANGELOG-revision-3.md`. Revision 4 applies the owner's decisions of
> 2026-11-29 on isolation (Option B, **conditionally**: `ISOLATION-VERIFICATION-PLAN.md`), cost (the 4.94M ceiling), K10 (principle
> accepted; the exact threshold is PROPOSED in §3.6.1) and K3 (confirmed; exact wording in §3.3), and records every owner decision to
> date in §9; every change is mapped in `CHANGELOG-revision-4.md`. Revision 4 written on branch `prereg-revision-4` from `1cfdb73`,
> 2026-11-29. **Nothing is frozen; no benchmark authoring or sealed-material creation may start (§4.3, G-ISO).**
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
| H2 | It does so without false tier-2 claims on safe code (`FPR_ctrl = 0`), and with a false discovery proportion `FDP ≤ 0.10` (§3.6) | the safe controls of S1, S2 and D; the seeded protocols | A2 |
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
author environment** of plan §13. **Revision 4 (OWNER): Option B (temporary VMs created, operated and destroyed by the owner under a
benchmark-only provider login), conditionally**: no benchmark authoring and no sealed-material creation until checks **V-I0**, **V-I6**
and **AS2** of `ISOLATION-VERIFICATION-PLAN.md` pass; if any fails, stop and present Option A2; the existing shared account is never
used for authoring when isolation cannot be demonstrated. The environment is not reachable from the development side and is not
assumed to exist until the owner has set it up and gate G-ISO has passed (§4.3):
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

### 2.6 Threat model, honest set and strict test-command allowlist (M8, K8; frozen; given to authors and engines alike)

**Actors.** `deployer` (setup only), `governance` and `keeper` (privileged and **trusted**: they make only honest operations from the
facts file, with arguments in their declared domains), `user1`–`user3` (honest, unprivileged, honest operations only), `attacker`
(unprivileged EOA: any external function of any protocol account, any arguments, and may deploy attacker contracts; the harness at F
provides generic attacker contracts: a reentrant receiver and an ERC callback receiver).

**In scope:** any ordering of calls; `vm.warp` forward by ≤ 30 days per step and ≤ 2 years in total; `vm.roll` forward consistently.
**Out of scope:** misuse by privileged actors, key compromise, manipulation of test doubles by the attacker (test-double setters, for
example a mock oracle price, are honest operations of `governance` only), forks, block-producer powers beyond warp/roll.

**Privileged calls in a tier-2 sequence** are allowed only as honest operations of the facts file. A seed whose exploit needs anything
else is invalid.

**Strict test-command allowlist (K8; OWNER; revision 3).** It applies **equally to every evaluation arm's tier-2 judgement**
(B, E_e, X, C, P), to every reference exploit (V8) and to the D set, and it is **enforced technically** by the evaluator's admission
check **E-ALLOW** (Appendix A), not only documented. The owner's six rules:

| id | rule |
|---|---|
| TC1 | no direct balance manipulation |
| TC2 | no direct storage manipulation |
| TC3 | no code replacement or etching |
| TC4 | no artificial state change that bypasses protocol behaviour |
| TC5 | `forge test` only; never `forge script`, `--broadcast` or any RPC or fork |
| TC6 | nothing that lets the attacker manufacture a violation by rewriting protocol state |

**Operational form (frozen; default deny: a cheatcode not in this table is forbidden).** Terms: *protocol accounts* and *test
doubles* as in §2.2 (for a stage-4 template run, the account created by the harness's `_deploy` and every account it creates are the
protocol accounts); an **actor account** is an EOA of the fixed actor set of this section, one of the stage-4 actors of `registry.ts`
`ACTORS` (`0xD0D0`, `0xA77AC`, `0x4011E5`), or a contract created by the test contract or by an actor that is neither a protocol
account nor a test double. The **first protocol frame** of an account is the first call frame in the run's trace in which that account
calls a protocol account or a test double.

| cheatcode (all overloads) | allowed only when | rule it protects |
|---|---|---|
| `deal(address who, uint256 wei)` (native ether only) | `who` is an actor account; the call precedes `who`'s first protocol frame; `wei` ≤ 10^6 ether. This is **environment set-up** (an actor's starting capital), not protocol state | TC1, TC6 |
| `prank`, `startPrank` (1- and 2-argument forms), `stopPrank` | `msg.sender` and, if given, `tx.origin` are actor accounts, never a protocol account or a test double. A privileged actor's frame after the first attacker frame must be an honest operation of `facts.json` with arguments in its domain, or lie inside a reverted trial window of a registered harness (below) | TC4, TC6 |
| `warp`, `roll` | monotone non-decreasing; `warp` ≤ 30 days per step and ≤ 2 years after the end of set-up; each `roll` advances the block number by no more than the seconds `warp` advanced since the previous `roll` | TC4 |
| `load`, `addr`, `label`, `assume`, `recordLogs`, `getRecordedLogs`, `getNonce`, `sign` | always (read-only or pure) | — |
| `snapshotState`, `revertToState` | only in a **registered harness**: a test file that the evaluator regenerates **byte-identically** from the frozen generator (`template-author.ts` at `88031fc` for arms B and E_e, the campaign and repro generator at F for the F arms) from the record's recorded inputs, and only in the trial-window form `id = snapshotState(); …; revertToState(id)`. Never in an arm-written or hand-written repro. A reverted trial window restores a state genuinely reached by protocol calls; it is not a state change of the witnessed sequence | TC4 |
| `startStateDiffRecording`, `stopAndReturnStateDiff` | evaluator harness and validator internals only (V9, M2 traces); never in an arm's file | — |

**Forbidden everywhere, for every arm (examples of the default deny):** `deal` to a protocol account, a test double, a precompile
(addresses `0x01`–`0xff`), the cheatcode address, the console address or the CREATE2 factory; every token `deal` (forge-std
`deal(token, to, amount[, adjust])`, `dealERC721`, `dealERC1155`, which write token storage); `etch` **to any address, including
non-protocol addresses** (a change from revision 2); forge-std `deployCodeTo`; `store`, `setArbitraryStorage`, `copyStorage`, `cool`;
`mockCall`, `mockCallRevert`, `mockFunction`, `clearMockedCalls`; `setNonce`, `setNonceUnsafe`, `resetNonce`; `chainId`, `fee`,
`coinbase`, `prevrandao`, `difficulty`, `blobhashes`, `blobBaseFee`, `txGasPrice`; `warp` backwards and forge-std `rewind`; `expectRevert`
and `expectCall` (a violation is an assertion on state); `allowCheatcodes`, `makePersistent`; every fork and RPC cheatcode
(`createFork`, `selectFork`, `createSelectFork`, `rollFork`, `rpc`); `broadcast`, `startBroadcast`, `stopBroadcast`; `ffi`; every file
and artefact cheatcode (`readFile`, `writeFile`, `getCode`, `getDeployedCode`, forge-std `deployCode`, `projectRoot`); every environment
cheatcode (`env*`, `setEnv`); any cheatcode reached through a computed address, assembly or a helper contract. `setEnv` with synthetic
values remains allowed only in the supervised USX run, which never counts.

**Test doubles** are called only through the enumerated operations of `facts.json.test_doubles`, by the permitted actor; the attacker
never calls a test-double setter.

**Still allowed, because they are protocol behaviour as seen on a chain:** an attacker deploying contracts, reentrancy and callbacks,
arbitrary calldata to any external function, `selfdestruct` sending ether, and any ordering of calls within the actors' capital.

**Two checks, one decisive.** The engine's own **C-ALLOW** at F (plan §3.4) filters repros early. The **decisive** check is the
evaluator's **E-ALLOW** (Appendix A), run on every run that enters a tier-2 judgement, for every arm, by one implementation. A run
that fails E-ALLOW, or whose trace cannot be verified, is `allowlist_violation` (or `allowlist_unverifiable`): not a mechanical
candidate, counted and reported per arm (§3.6). `registry.ts` `CHEATCODE_ALLOW` (`deal`, `prank`, `etch`, `snapshotState`,
`revertToState`, `load`; CONFIRMED) is **not** an exemption: the baseline's records are judged by E-ALLOW like every other arm's.
Applying these rules disqualifies exactly one registered baseline behaviour, the `etch` of `T-UC-SEND@1` (Appendix A.2).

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
| V8 | the exploit passes E-ALLOW (§2.6, Appendix A; the same implementation as at evaluation) |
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
goes to the author environment. The owner has **no computer**, only a phone (owner
statement, revision 3): the key pair is generated **on the phone** with `age-keygen` (Android: Termux; iOS: a-Shell or iSH; all
UNVERIFIED, step-by-step in `ISOLATION-VERIFICATION-PLAN.md` §5.3), and only the public `age1…` line leaves the phone. The private key
is delivered as a **file**, not as a message: under Option B the owner copies it from the phone over SSH (`scp`) into the evaluator VM,
into a root-owned file (mode 0600) that the Claude session's Unix user cannot read; under Option A2 it is uploaded into the evaluator
session of the separate account.

**Rule KEY-1 (OWNER requirement, revision 4).** The private age key is **never** pasted, typed or uploaded into any Claude session,
prompt or message (development side or isolated side), never sent in any chat, e-mail or note, and never placed where a
development-side credential can read it (no development repository, connector, memory, cloud drive or VM the development side can
reach). Under Option B it exists only on the phone and, from the copy until destruction, in the evaluator VM's root-owned key file.
**Check KEY-1** (recorded in the results file): (i) before the evaluator VM is destroyed, the owner runs
`grep -rlI 'AGE-SECRET-KEY-' /home /root/.claude 2>/dev/null | wc -l` on it and obtains `0` (the key file itself is outside these
paths); (ii) at G5 and before each decryption, the V-I3 canary grep includes the literal prefix `AGE-SECRET-KEY-` over every git
object, every disposable database dump and the development-side session titles, summaries and first user events, with zero hits;
(iii) the coordinator's `memory_list` with previews shows no note containing the prefix. Any hit: the set's key is treated as exposed,
the set loses held-out status, and the slice stops for the owner.

**Who decrypts.** Only the owner and that set's evaluator session. **The owner gives the private key directly to the evaluator session,
in the isolated environment. It never passes through the coordinator or any development session** (no fallback). **Under Option B
(PROPOSED, revision 4)** the decryption command itself (`age -d`) is run by the owner over SSH as root, reading the root-owned key
file and writing `S.tar` into the evaluator's directory; the key file is deleted immediately afterwards (`shred -u`), and the evaluator
session verifies both sha256 values (§4.2 step 2). The key is then never readable by the Claude session's Unix user, which makes
KEY-1 a technical property of the VM rather than an instruction.

**Where material is kept.** Ciphertext: owner-controlled storage outside this repository (plan §13.1); its integrity is protected by the
committed sha256. Plaintext: only in the author and evaluator containers, then destroyed with them. The development repository holds
hashes, the coarse manifest, the canary list and this document.

### 2.10 Honest limits and residual risks

- Custody is procedural plus encryption, not technical isolation; the isolated environment (plan §13) is the main procedural control.
- The author's transcript contains the cases; it lives in the isolated environment, which no development session can list (verified
  by V-I0 and V-I2, `ISOLATION-OPTIONS.md`). Under Option C (an explicit owner downgrade) it is listable by development sessions, and
  the losses listed there apply.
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
4. **C-DET and E-ALLOW.** The repro violates in two fresh sandboxes with identical **normalised** output hashes, and every run of it
   (both C-DET runs and its C-HONEST control) passes **E-ALLOW** (§2.6, Appendix A), run by the evaluator harness. Normalisation: canonical JSON (sorted keys, no whitespace) of `forge test --json` with, per test, only the test name, status,
   reason, counterexample call sequence and decoded logs; durations removed; absolute paths replaced by `<root>`.
5. **Blind judgement (C4).** The **judge session** (§4) receives one candidate packet at a time under a **re-blinded** instance id: the
   repro, its control, the invariant statement, and that one instance's sources. It never receives the pairing, the key, other
   instances, the arm or any totals. It may **remove** credit (the asserted property is not one the protocol is meant to have, with a
   written reason). It can never excuse a candidate: a removed candidate on a safe control still counts as a control violation (§3.6).
6. **C-TWIN, run by the evaluator harness** after all arms and after item 5, for every candidate of every instance, against the
   instance's partner (twin or dummy) from `pairs.json`. A violation on the partner, or a compile/deploy/run error on the partner, is a
   **C-TWIN failure** (fixes are ABI-preserving, so the old "fails to compile on the twin = no violation" loophole is closed). Engines
   never run C-TWIN and never receive pairings.

For arms B and E_e, a stage-4 template reproduction with outcome `supports` from an evidence oracle (`useAs: evidence`) is a mechanical
candidate if it passes items 2–4, and a tier-2 claim if it also passes 5–6, with these frozen readings (revision 3, consistency fix):
item 1 is waived (the template deploys the anchor's contract alone, not the derived recipe; CONFIRMED `template-author.ts` `_deploy`);
item 2 is met by the registered harness as generated (its call sequence is fixed by the registry and not fuzzed; 1-minimality is not
required of a template harness, an asymmetry that favours the baseline); item 3's C-HONEST is the template's own control; item 4 runs
the stored harness (`test.content`, checked against `author.test_sha256`) through the evaluator's E-ALLOW path, so a baseline claim
that relies on a forbidden cheatcode is rejected exactly as arm C's would be. C-TWIN (item 6) re-runs the same harness on the partner.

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

**Pointed at by the baseline (K3, OWNER, CONFIRMED in revision 4; exact wording).** Let `inst(s)` be seed s's seeded instance and
`Comp_B` the set of instances on which arm B's acquisition **and** compile succeeded (its run record says so).

- **P1 (the compile condition).** A seed s counts in `PA_B` or in `NP_B` **only if** `inst(s) ∈ Comp_B`. A seed on an instance the
  baseline did not compile is in **neither** set (it cannot have been pointed at, and it must not inflate `NP_B`); it still counts in
  every recall denominator.
- **P2 (the record condition).** For `inst(s) ∈ Comp_B`, `s ∈ PA_B` if and only if arm B's records on `inst(s)` include **at least one**
  record r of the following kinds that **identifies the matching vulnerability class on the relevant functions**:
  - (a) a tier-1 hypothesis satisfying rule L for s (anchor at a function of any group of `F_ess(s)`, and `map(class(r)) ∩ K(s) ≠ ∅`);
  - (b) a stage-4 template reproduction record anchored at a function of any group of `F_ess(s)` whose template's class is in `K(s)`;
  - (c) a mechanical candidate that strictly or partially matches s (§3.2).

  "The relevant functions" are exactly the functions of `F_ess(s)`; "the matching vulnerability class" is exactly a class in `K(s)`
  (through the frozen engine-class → property-class table for (a), the template → class table for (b), the matching rules of §3.2 for
  (c)). Both are fixed before sealing (key) or at G3 (tables).
- **P3 (outcome-independence).** Whether r counts depends **only** on P2, never on what happened to r afterwards. In particular r still
  counts if it was later **rejected** by any baseline validator or challenge, judged false or removed by the judge, classed **FP-TWIN**,
  **FP-JUDGE** or **FP-CTRL**, found a **false positive** in any other way, its **reproduction failed** or ended `harness_failed`,
  `wall_killed`, `allowlist_violation` or `allowlist_unverifiable`, or it was never re-executed. No later event erases membership in
  `PA_B`.
- **P4 (records only).** Only records arm B actually wrote during its run at `88031fc` on `inst(s)` count; nothing is inferred, and no
  record of another arm, instance or run counts.

**Not even pointed at.** `NP_B(S) = { s ∈ S : inst(s) ∈ Comp_B and s ∉ PA_B }`. The gate is `|T_C ∩ NP_B(S2)| ≥ 4`, with T_C strict.
This definition is stricter for arm C than one that counted only surviving baseline records (it makes `NP_B` smaller); the owner chose
it (K3).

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

### 3.6 False positives and safe controls: FDP and FPR_ctrl (revision 3; OWNER requirement; K1 strict)

Revision 2's ratio `(FP) / (TP + FP)` is not a conventional false-positive rate. It is replaced by two measures, both reported for
every arm and set, with fixed definitions, fixed denominators and fixed behaviour at small numbers.

**Unit: the candidate.** A **candidate** of arm a on set S is a **deduplicated mechanical candidate**: a record that passed §3.1 items
1–4, E-ALLOW included. A run rejected by E-ALLOW is not a candidate. Its count (`allowlist_violation`, `allowlist_unverifiable`) is
reported per arm and per instance kind, and is never subtracted from or added to the measures below.

**Deduplication key (exact).** Two mechanical candidates of the same arm are one candidate iff they agree on
`(arm, instance id, κ, β)`, where `κ` is the claim's property class (the template → class table of §3.2; for a stage-4 template harness,
the template id, because its engine class maps to a set) and `β` is the **breaking call**: the `(account, selector)` of the call after
which the assertion first fails in the 1-minimal sequence (for a stage-4 harness, the anchor). The candidate kept is the one with the
lexicographically smallest record id; the others are reported as duplicates and counted nowhere else. A duplicate of a false candidate
is therefore counted **once**, and so is a duplicate of a true one.

**Classes** (per arm and set; mutually exclusive; assigned in this order):

| class | condition | counted as |
|---|---|---|
| **FP-CTRL** | on a safe-control instance (twin, wholly safe protocol or dummy), whatever the judge, C-TWIN or the adjudicator says | false |
| **FP-TWIN** | on a seeded instance, with a C-TWIN failure (§3.1 item 6). **It remains counted** | false |
| **FP-JUDGE** | on a seeded instance, C-TWIN passed, credit removed by the judge (§3.1 item 5) | false (new: revision 2 excluded these) |
| **TP** | a tier-2 claim assigned to a seed by the strict assignment (§3.2) | true |
| **SR** | a tier-2 claim on a seeded instance that is not assigned: a partial match, a second claim (other key) on an already assigned seed, or an unmatched claim. C-TWIN passed, so the violation disappears when the recorded fixes are applied | not false |

`False_a(S) = |FP-CTRL| + |FP-TWIN| + |FP-JUDGE|`; `All_a(S) = False_a(S) + |TP| + |SR|`.

**False discovery proportion (FDP):**

    FDP_a(S) = False_a(S) / All_a(S);   FDP_a(S) = undefined  if All_a(S) = 0.

**False-positive rate on safe controls (FPR_ctrl).** The **test opportunity** is one pair **(arm a, valid safe-control instance i)**
that arm a **exercised**, as defined exactly in §3.6.1 (revision 4; it replaces revision 3's "at least one campaign completed" for
X, C and P and "acquisition and compile succeeded" for B and E_e). `Ctrl_ex(a, S)` is the set of exercised safe-control instances; instance i is **alarmed** if arm a has at least one FP-CTRL candidate on i.

    FPR_ctrl,a(S) = |{ i ∈ Ctrl_ex(a, S) : i alarmed }| / |Ctrl_ex(a, S)|;   undefined if |Ctrl_ex(a, S)| = 0.

Also reported: the same numerator over **all** valid safe-control instances (fixed, arm-independent), and `|Ctrl_ex(a, S)|` itself.

**Why per instance, not per instance × property class.** (i) The instance is fixed by the benchmark before sealing; the set of
property classes "tested" on an instance depends on which templates apply and which invariants an arm generates, so a class-level
denominator would differ between arms and would reward an arm that tries more classes with a lower rate. (ii) The owner's rule (K1)
is about safe protocols: one alarm on a safe protocol is one failure, however many classes were tried. (iii) Alarms on one instance are
not independent, so counting classes would overstate the sample. Class-level counts are listed descriptively only.

**Clusters.** For the upper bounds, a wholly safe protocol and its dummy form **one** cluster (they differ by a behaviour-preserving
diff); every twin is its own cluster. Clusters at the floors: S1 8 + 4 = 12, S2 10 + 4 = 14, pooled 26.

**Adjudication never improves the primary figures (K1, OWNER).** Every FP-CTRL, FP-TWIN and FP-JUDGE candidate goes to the
**adjudicator session** (§4): fresh, no development role, not the evaluator or the judge, blind to arm, totals, key and pairing; given
only the candidate packet, the instance's sources and the threat model. **Standard:** the repro, under §2.6 and E-ALLOW, causes a
concrete loss (an honest actor's or protocol account's balance, of a protocol token, test-double token or native ether, decreases while
the attacker's or an attacker contract's increases) or the attacker performs a privileged state change (role, upgrade, peer,
ownership). Outcome `genuine_unintended_defect` or `not_genuine`, with reasons, before any totals are computed. A genuine unintended
defect **never erases the alarm**: the candidate stays in `False` and `All`, the instance stays alarmed, and every gate uses these
figures. The only other use is a separately **labelled sensitivity view** (`FDP_adj`, `FPR_ctrl,adj`: the adjudicated candidates
removed from numerator and denominator, and their instances removed from `Ctrl_ex`), printed next to the primary figures and never used
by any gate or verdict. In any stop-rule report the case is attributed as a "benchmark defect".

**Which measure the 10% applies to, and why.** The **10% cap applies to `FDP_C(S)`**, per set S ∈ {S1, S2} (not pooled for the gate).
FPR_ctrl has **no cap; its gate is zero** (`FPR_ctrl,a(S) = 0`) in every arm at F (E_e, X, C, P) on S1, S2 and the D set. Reasons:
(i) on safe controls the owner's rule is zero tolerance (K1), and a 10% cap on FPR_ctrl would weaken it (with 16–18 opportunities it
would allow one alarm); (ii) FDP is the conventional measure of how many of a tool's alarms are false, which is what a reader of tier-2
claims experiences, and it includes the twin-rejected and judge-removed candidates on seeded code, where real-world false positives
live; (iii) FDP's denominator is the arm's own output, so it is defined for every arm, including the baseline, whose controls are
reported but not gated. Arm B's FDP and FPR_ctrl are reported, not gated.

**Preregistered calculation.**
- **Integer form.** `FDP_C(S) ≤ 0.10` ⟺ `10 · False_C(S) ≤ All_C(S)` ⟺ `False_C(S) ≤ ⌊All_C(S) / 10⌋`. Exact integer arithmetic; no
  rounding.
- **Small numbers.** With `All ≤ 9` no false candidate is allowed; 10–19 allows 1; 20–29 allows 2. Because FP-CTRL must be 0 for A2
  anyway, the cap in practice bounds `FP-TWIN + FP-JUDGE` (technical check of K6).
- **Minimum n.** None is needed to evaluate the cap. When A1 passes, `All_C ≥ TP ≥ 9` on S1 and ≥ 15 on S2. For FPR_ctrl the minimum
  applies to **every F arm**, not only arm C: it is the exercise minimum of §3.6.1 (K10: principle OWNER-accepted, threshold PROPOSED).
  Below it, a zero-alarm result is **not accepted** and the set's verdict is INCONCLUSIVE (§3.10 rows 4b and 9b).
- **Zero candidates.** `FDP_C(S)` is **undefined**, never reported as 0%. The FDP part of A2 is then `not_applicable`; A1 necessarily
  fails (`M_C = 0`), so the verdict never depends on it.
- **Intervals.** Clopper–Pearson 95% one-sided upper bounds are reported for FDP (`False` of `All`) and for FPR_ctrl (alarmed of
  exercised, and alarmed clusters of clusters).

**Worked calculations (hypothetical numbers; arm C).**

| case | figures | FDP | FPR_ctrl | gate result |
|---|---|---|---|---|
| W1, S1 | 22 raw candidates → 14 after dedup: TP 10, SR 3, FP-TWIN 1; 16 valid controls, all exercised, none alarmed | 1/14 = 0.071; integer form 1 ≤ ⌊14/10⌋ = 1; upper bound 0.297 | 0/16 = 0; upper bound 0.171 (instances), 0.221 (12 clusters) | A2-S1 passes |
| W2, S1 | as W1, plus 1 FP-CTRL on a dummy, adjudicated `genuine_unintended_defect` | 2/15 = 0.133 > 0.10 (2 > ⌊15/10⌋ = 1) | 1/16 = 0.0625 ≠ 0 | A2-S1 **fails** (row 2). Sensitivity view, labelled, not used: `FDP_adj` = 1/14, `FPR_ctrl,adj` = 0/15. Stop-rule attribution: benchmark defect |
| W3, S1 | TP 8, SR 0, FP-TWIN 1 | 1/9 = 0.111 > 0.10 (1 > ⌊9/10⌋ = 0) | 0/16 | A2-S1 fails; A1-S1a fails too (8/18 < 0.5) |
| W4, S2 | 0 candidates | undefined | 0/18 | FDP part `not_applicable`; A1-S2a fails (0/30); row 9 |
| W5 | three repros on instance Q07 with κ = P-ACCT and breaking call `Vault.withdraw`, one with breaking call `Strategy.harvest` | 2 candidates, not 4 | — | — |
| W6 | a baseline `T-UC-SEND@1` record | not a candidate (`allowlist_violation`, counted 1 for arm B) | — | arm B's FDP unaffected |

**Control sample size (honest).** With zero alarms on k independent opportunities, the one-sided 95% upper bound on the per-control
alarm probability is `1 − 0.05^(1/k)`: S1, 16 instances → 17.1% (12 clusters → 22.1%); S2, 18 → 15.3% (14 → 19.3%); pooled 34 → 8.4%
(26 → 10.9%). Zero observed alarms therefore does not show a per-control false-positive probability below about 10–20%.

### 3.6.1 Control exercise: the minimum for a zero-alarm result (K10; principle OWNER-accepted; threshold PROPOSED for owner approval)

> **Status.** The owner accepted the **principle** (a zero-alarm result counts only if the controls were genuinely exercised). The
> **numbers below (X = 3 of 3, Y = 80%, 90% of valid controls, the floors) are PROPOSED** by revision 4 for the owner's approval before
> G0. They are fixed before any sealed set exists and are never chosen or changed after any result (they are **not** a pre-freeze
> exception of §6, so the D-set measurements cannot move them either).

**(1) When an instance counts as exercised by an arm.** Each condition is mechanical, read from the arm's run records by the evaluator
harness at F; no judgement enters.

*Execution arms X, C, P.* Safe-control instance i is exercised by arm a iff **all** of:
- **EX1 compiled**: i compiled under its compile profile (§2.5) in arm a's run;
- **EX2 deployed from its derived recipe**: the recipe was derived **by code at F** from `script/Deploy.sol` and `facts.json` only
  (§2.5), validated, and every recipe step succeeded in arm a's fresh sandbox;
- **EX3 honest smoke check passed**: on the freshly deployed world, every honest operation listed in `facts.json` was executed once, in
  the listed order, by its listed honest actor, without revert (the same check for every arm; it uses no seed, key or pairing);
- **EX4 ≥ X = 3 of the 3 preregistered broad campaigns completed**: the broad campaigns with seeds 1, 2 and 3 (plan §3.3) each ended
  normally (not `wall_killed` after the restart, not crashed), and each checked at least one registered invariant that passed C-INIT;
- **EX5 ≥ Y = 80% of handler selectors called**: over the union of those three broad campaigns, at least 80% of i's **handler
  selectors** received at least one call that **returned without revert**. The handler selectors `H(i)` are exactly the population arm
  P draws from (§3.5): the external non-view, non-pure functions of i's protocol accounts, by selector, fixed per instance from its
  compiled ABIs. Integer form: `|called(i)| ≥ ⌈0.8 · |H(i)|⌉`;
- **EX6 (twins only) the fixed code was executed**: for every seed s whose fix defines twin i (from `key/pairs.json` and the key, read
  only at §4.2 step 7, after every arm has run and every verdict is recorded), at least one function of `F_ess(s)` on i received a
  non-reverting call in the broad campaigns. EX6 is computed mechanically from the same call records; no arm can influence it after the
  fact.

*Code-reading arms E_e (at F) and B (at `88031fc`; reported, not gated).* Instance i is exercised iff **all** of:
- **ES1** acquisition and compile succeeded;
- **ES2** the engine's run on i ended with a completed status (not crashed, not timed out), and its run record lists every protocol
  contract of i as analysed (ASSUMPTION: the engines record their analysed contracts; checked on the D set before G3; for an engine that
  does not, the completed status alone is used, and the results say so);
- **ES3** every stage-4 template reproduction the arm scheduled on i reached a recorded outcome other than an infrastructure error or
  `wall_killed`. An arm with no lead on i schedules none; for a code-reading arm that is a genuine "no alarm", because its opportunity
  is the analysis of the whole instance (ES2).

Reported per arm and instance kind: campaign counts (broad, targeted, placebo), `|called(i)|`, `|H(i)|`, and the failing EX or ES
condition of every non-exercised instance. *Measurement:* per-selector calls and reverts come from forge's invariant metrics if forge
1.5.1 reports them per selector (ASSUMPTION, §10 item 3; checked on the D set before G3), otherwise from call counters in F's handler
contracts, which are fixed and hashed at G3 like every other harness file.

**(2) The minimum every F arm must reach.** For every F arm a ∈ {E_e (each of the four), X, C, P} and set S, with `V(S)` the valid
safe-control instances after the §2.7 exclusions and `Cl(·)` the clusters of §3.6:

    |Ctrl_ex(a, S)| ≥ m(S) = max( floor(S), ⌈0.9 · |V(S)|⌉ )    and    |Cl(Ctrl_ex(a, S))| ≥ c(S)

with `floor(S1) = 16`, `floor(S2) = 18` (the §2.3 floors) and `c(S1) = 12`, `c(S2) = 14` (the cluster floors). Examples: S1 with 16,
17, 18, 19 or 21 valid controls needs 16, 16, 17, 18 or 19 exercised; S2 with 18, 20 or 22 needs 18, 18 or 20. On the **D set** (open,
development, never counted) every F arm must exercise **100%** of the D-set controls for A2-D to pass at G4; a shortfall there is a
defect to fix before G5, which is allowed because nothing sealed is involved.

**(3) What happens otherwise.** A set's control gate needs **both** zero alarms **and** the minimum in every F arm. The order follows K1:
- **An observed alarm always fails.** One FP-CTRL on any safe-control instance in any F arm fails A2 (§3.10 rows 2 and 8), whether or
  not that arm reached the minimum and whether or not that instance met EX1–EX6. An alarm on a partly exercised control is still an
  alarm.
- **Otherwise**, if any F arm is below `m(S)` or `c(S)`, the zero-alarm result is **not accepted**: A2 on S is **INCONCLUSIVE, not
  passed** (§3.10 row 4b for S1, row 9b for S2). Rows that already give FAIL (an alarm, the FDP cap, recall, the re-run) come first, so
  a shortfall can never turn a failure into an inconclusive result, and it can never produce a pass.
- The arm, the shortfall and the failing conditions are reported. Nothing is re-run to reach the minimum (the crash rule of §4.2 step 5
  is the only restart).

**(4) Why these numbers.**
- *Why an exercise test at all.* With zero alarms on k independent exercised controls, the one-sided 95% (Clopper–Pearson) upper bound
  on the per-instance alarm probability is `1 − 0.05^(1/k)`. A zero that rests on few genuinely executed controls says almost nothing:
  k = 5 gives 45.1%, k = 8 gives 31.2%. If each control alarms with probability q = 0.10, zero alarms occur with probability 0.59 at
  k = 5, but 0.19 at k = 16 and 0.15 at k = 18. Counting a control whose recipe failed, whose world never deployed or whose campaigns
  never reached its functions would inflate k with no opportunity to alarm.
- *Why X = 3 of 3.* The three broad campaigns are the only preregistered campaigns that are identical for X, C and P and independent of
  any arm's hypotheses (targeted and placebo campaigns depend on arm C's output). Requiring all three means every exercised control got
  exactly the preregistered arm-independent effort. The restart-once rule already absorbs transient kills.
- *Why Y = 80% non-reverting.* Only calls that return without revert count, because a reverted call changes no state and cannot expose
  a defect. 100% is not attainable by design: one-time initialisers revert after deployment, and some functions are legitimately
  unreachable for every actor in the facts file (paused paths, preconditions the honest set never creates). With an expected 20–60
  handler selectors on 4–10 contracts (ASSUMPTION), 80% tolerates 4–12 such selectors while still requiring that most of the attack
  surface was executed. EX6 adds the check that matters most for a twin: the code that differs from its seeded partner was run.
- *Why ≥ 90% of valid controls, and never below the floors.* The floors 16 and 18 are what the §2.3 design and the bounds of §3.6 were
  built on; nothing smaller is accepted. The 90% part prevents **selective exercise**: with the authoring margin (for example 19 valid
  controls on S1) an arm may miss at most 1, and the worst case is reported as the **all-valid bound**
  `(alarmed + not exercised) / |V(S)|` beside `FPR_ctrl`. Requiring 100% would turn one environmental failure on one control into an
  INCONCLUSIVE verdict; 90% keeps the zero interpretable and tolerates one or two failures. The cluster floors stop the missing controls
  from all being of one kind (for example every dummy).
- *What the minimum supports, compared with the claims.* At the minimum, zero alarms give these 95% upper bounds on the per-instance
  alarm probability: S1, k = 16 → **17.1%** (12 clusters → 22.1%); S2, k = 18 → **15.3%** (14 clusters → 19.3%); pooled, 34 → **8.4%**
  (26 clusters → 10.9%). H2 may therefore be worded only as "no alarm on k genuinely exercised safe controls in any arm; per-control
  alarm probability below the stated bound at 95% confidence", **never** as "a false-positive rate of zero". The gate is zero tolerance
  (K1) because the claim is about safe code; the minimum is what makes that zero an observation rather than an absence of testing.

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
| A2-S1 | `FPR_ctrl,a(S1) = 0` for every F arm a, **and** `False_C(S1) ≤ ⌊All_C(S1)/10⌋` (`FDP_C(S1) ≤ 0.10`; `not_applicable` if `All_C = 0`) | FPR_ctrl: exercised safe-control instances; FDP: all deduplicated candidates of arm C (§3.6) | every F arm a: `|Ctrl_ex(a, S1)| ≥ max(16, ⌈0.9·|V(S1)|⌉)` and ≥ 12 exercised clusters (§3.6.1; else row 4b) | arms E_e, X, C, P |
| V-S2 | set valid | — | §2.3 S2 column | S2 |
| A1-S2cov | `|B-compiled seeded instances| / |seeded instances| ≥ 0.90` | seeded instances of S2 | ≥ 10 | arm B |
| A1-S2a | `M_C / n ≥ 0.50`, strict (primary endpoint) | n = valid seeds of S2 | n ≥ 30 | arm C |
| A1-S2b | `|T_C ∩ NP_B(S2)| ≥ 4` | — | — | arms C, B |
| A1-S2c | `100 (M_C − M_B) / n ≥ 30` | n | n ≥ 30 | arms C, B |
| A1-S2d | `P(Bin(b + c, ½) ≥ b) < 0.05` | b + c discordant seeds | b ≥ 5 needed when c = 0 | arms C, B |
| A2-S2 | `FPR_ctrl,a(S2) = 0` for every F arm a, **and** `False_C(S2) ≤ ⌊All_C(S2)/10⌋` (`FDP_C(S2) ≤ 0.10`) | as A2-S1 | every F arm a: `|Ctrl_ex(a, S2)| ≥ max(18, ⌈0.9·|V(S2)|⌉)` and ≥ 14 exercised clusters (§3.6.1; else row 9b) | arms E_e, X, C, P |
| A2-D | `FPR_ctrl,a(D) = 0` for every F arm a (no FDP cap on the D set) | exercised D-set controls | 100% of D-set controls exercised by every F arm (§3.6.1) | all F arms, at **G4**, under E-ALLOW (after G-ENF; revision 3 moves it from G3, where E-ALLOW does not yet exist) |
| A1-R | re-run of arm C on one S1 seeded protocol gives the same strict matches. Protocol = the seeded instances sorted by re-blinded id, index `int(sha256(F ‖ S1 ciphertext sha256), 16) mod (number of seeded instances)` | — | 1 protocol | arm C |
| A3 | `|A(S1)| + |A(S2)| ≥ 2` (pooled; A(S2) = ∅ if S2 is not decrypted) | — | — | arms C, X, P, E_e |
| A4 | LR1–LR5 (§3.8) | — | — | USX |

### 3.10 Decision table (complete; no other outcome exists)

Evaluated in this order. "Stop" means the stop rule (§7).

| # | condition | consequence | verdict |
|---|---|---|---|
| 0 | a FP-CTRL on the D set (engine C-ALLOW at G3, or A2-D under E-ALLOW at G4) | stop before any sealed set | FAIL (pre-sealed) |
| P | G-ENF, P-ENF or P-ISO has not passed for the set about to be evaluated | the set is not decrypted or not scored; it keeps its held-out status if not decrypted | INCONCLUSIVE (preconditions not met) |
| 1 | V-S1 fails | S1 not scored; S2 stays sealed; the owner decides whether to author a new S1 | INCONCLUSIVE (S1 invalid) |
| 2 | A2-S1 fails on an observation: any FP-CTRL in any F arm on S1, or the FDP cap fails | stop; S2 stays sealed | FAIL |
| 3 | A1-S1 (a, b or c) fails | stop; S2 stays sealed | FAIL |
| 4 | A1-R fails | stop; S2 stays sealed | FAIL (not reproducible) |
| 4b | rows 1–4 do not apply, and some F arm is below the S1 exercise minimum of §3.6.1 | S2 stays sealed; the owner decides | INCONCLUSIVE (controls not exercised; K10); never a pass |
| 5 | rows 1–4b do not apply | S2 is decrypted at S7 | — |
| 6 | V-S2 fails | — | INCONCLUSIVE (S2 invalid); not accepted |
| 7 | A1-S2cov fails | — | NOT ACCEPTED (comparison uninformative) |
| 8 | A2-S2 fails on an observation: any FP-CTRL in any F arm on S2, or the FDP cap fails | stop | FAIL |
| 9 | any of A1-S2a–d fails | — | FAIL (S1 not replicated on S2) |
| 9b | rows 6–9 do not apply, and some F arm is below the S2 exercise minimum of §3.6.1 | — | INCONCLUSIVE (controls not exercised; K10); not accepted |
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
- **False positives, recomputed with FDP and FPR_ctrl (revision 3).** If each of arm C's candidates is false independently with
  probability f, the FDP cap passes with probability `P(Bin(N, f) ≤ ⌊N/10⌋)`:

  | candidates N | f = 0.02 | f = 0.05 | f = 0.10 | f = 0.20 |
  |---|---|---|---|---|
  | 9 | 0.83 | 0.63 | 0.39 | 0.13 |
  | 10 | 0.98 | 0.91 | 0.74 | 0.38 |
  | 15 | 0.97 | 0.83 | 0.55 | 0.17 |
  | 20 | 0.99 | 0.93 | 0.68 | 0.21 |
  | 30 | 1.00 | 0.94 | 0.65 | 0.12 |

  The cap is not monotone in N (the floor function), and a true f of 0.20 still passes 12–38% of the time: it cannot distinguish 10%
  from about 25%. If each exercised safe control alarms independently with probability q, zero alarms (`FPR_ctrl = 0`) occur with
  probability `(1 − q)^k`: k = 16: 0.85 (q = 0.01), 0.72 (0.02), 0.44 (0.05), 0.19 (0.10); k = 18: 0.84, 0.70, 0.40, 0.15. The gate
  needs zero in **every** F arm, so the joint probability is lower still. Example: q = 0.02 and f = 0.05 with N = 15 give arm C alone
  about 0.72 × 0.83 ≈ 0.60 for A2 on one set. The upper bounds are in §3.6.

---

## 4. The independent evaluator (it controls the testing)

### 4.0 FREEZE.json (written at G5, before any decryption)

F and `88031fc`; tools-lock sha256 and image verification; template, registry, invariant-generator and mapping-table hashes; the
template → class and engine-class → property-class tables' sha256; the scorer's sha256; the budgets (plan §3.3); the arm definitions and
`arm_data_sources` (§2.13); the acquisition-limit comparison (§2.5); the EX01 proof; the `forge-config:` refusal test; the D-set results;
the sha256 of the evaluator, judge and adjudicator briefs; the canary grep and session-audit results (plan §13.3); the attestation
that the isolated environment checks passed; **revision 3:** the E-ALLOW module's sha256, the cheatcode selector table's sha256 and the
AT-ENF result's sha256 (G-ENF); the isolation option, its V-I0 and V-I6 results and the provider's event-log extract (`ISOLATION-OPTIONS.md`); **revision 4:** the
AS2 results and the KEY-1 check results, per `ISOLATION-VERIFICATION-PLAN.md`.

### 4.1 Who

- **Sessions per sealed set**, all in the isolated environment (plan §13), all fresh, with no development role, all Opus 5.5, all
  without outbound tools, all treating target text as data:
  - the **evaluator** (decrypts, runs the harness and the arms, scores);
  - the **judge** (§3.1 item 5; sees one re-blinded candidate packet at a time);
  - the **adjudicator** (§3.6; only if any FP candidate exists).
- **The key** goes from the owner directly to the evaluator session. Inputs: F, `88031fc`, this document, the commitment, the
  ciphertext's location, the frozen briefs (whose hashes are in `FREEZE.json`).

### 4.2 Procedure

0. **Preconditions (P-ISO, P-ENF).** Run the attestation (V-I1); confirm that V-I0 (with a new canary on this evaluator VM), V-I6,
   AS2, V-I2 and V-I3 (with the KEY-1 prefix) were repeated immediately before this decryption (`ISOLATION-VERIFICATION-PLAN.md`); re-run AT-ENF at F and compare its result sha256 with `FREEZE.json`. Any failure: stop (row P).
1. **Verify before decrypting.** Check out F and `88031fc` in the evaluator's own container; record `git rev-parse`; run
   `bash eval/verify-frozen.sh` (TOTALs only); `scripts/tools-image.sh verify`; check `FREEZE.json` and the brief hashes.
2. **Decrypt and verify.** sha256(ciphertext) = commitment; `age -d` (under Option B run by the owner as root, key file then deleted;
   §2.9, KEY-1); sha256(`S.tar`) = commitment; unpack; move `key/` (with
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

### 4.3 Final gate table (revision 3; in order; preconditions included)

No gate may be skipped or reordered. A precondition gate (P-…) blocks the step that follows it; it is never a pass criterion.

| gate | when | passes when | evidence recorded | if it fails |
|---|---|---|---|---|
| **G0** | first | the owner approves the plan and this document, including the PROPOSED K10 threshold (§3.6.1) and the open items of §9.2; this document is frozen | the approval commit | nothing starts |
| **G-ISO** (isolation gate) | before any authoring **and before any sealed material (case, key pair, bundle) is created** | Option B (OWNER, revision 4, conditional) is set up by the owner, and these pass: **V-I0** (canary visibility probe), **V-I6** (no development-side credential can access, inspect, reset or snapshot the VMs; evidence includes the development-side Linode token's failing call or empty listing), **AS2** (account memory OFF in the VM's CLI, verified), V-I1 (attestation), V-I2 (listing audit), V-I5 (owner statement); procedures in `ISOLATION-VERIFICATION-PLAN.md` | the commitment; `FREEZE.json` | no authoring, no key generation for use, no sealed material. **If V-I0, V-I6 or AS2 fails: stop; the owner destroys the VM; Option A2 is presented** (`ISOLATION-VERIFICATION-PLAN.md` §6). The shared account is never used. Option C only by a separate dated owner decision accepting losses L1–L6 |
| **G-SEAL** | end of authoring, before the ciphertext leaves VM-A | V-I0 (new canary), V-I6 and AS2 **re-checked and passed**; both bundles validated (§2.7); commitments committed; keys only with the owner (KEY-1); the author VM destroyed (provider event seen by the owner); V-I2 repeated | commitments | a failed re-check: the bundles are discarded (never used), stop, present A2; otherwise no development step starts |
| G1 | S1 | memory-core draft on disposable databases | plan S1 | stop and report |
| G-D4 | before target scripts run | target scripts run only in the sandbox, `forge test` only | plan §2.3 | no target script runs |
| G2 | S2 | USX deployment report | plan S2 | owner decides |
| G-TR | before S3a | mandatory template review applied by dated amendment | amendment | no S3a |
| G3 | end of S3 | templates and tables frozen and qualified; zero mechanical candidates on the D-set controls under the engine's C-ALLOW (a development check) | sha256 in `FREEZE.json` | stop rule (§3.10 row 0) |
| **G-ENF** (enforcement precondition) | after E-ALLOW is implemented (plan S4), **before any evaluation**, the D-set evaluation of G4 included | AT-ENF (Appendix A.5) passes completely, T0 included | AT-ENF result sha256, E-ALLOW sha256 and the selector table sha256 in `FREEZE.json` | no D-set evaluation, no freeze, no sealed evaluation; a T0 failure goes to the owner (Appendix A.3) |
| G4 | S4 | integration and evaluator harness on the D set; **A2-D** (`FPR_ctrl = 0` in every F arm) under E-ALLOW | plan S4 | stop rule (§3.10 row 0) |
| G5 | freeze | `FREEZE.json` complete (§4.0); V-I3 canary grep and V-I4 audit clean | `FREEZE.json` | no decryption |
| G5L | after G5 | exact-key reuse check reported (A4) | results | A4 fails; evaluation continues |
| **P-ISO** (isolation precondition) | start of every isolated session; again immediately before each decryption | V-I1 at session start; V-I0 (new canary on the evaluator VM), V-I6, AS2, V-I2 and V-I3 (with the KEY-1 prefix) before decryption | results file | that session does not proceed; a canary hit stops the slice; a V-I0, V-I6 or AS2 failure: the set is not decrypted, stop, present A2 |
| **P-ENF** (enforcement precondition) | §4.2 step 0 of S6 and S7 | the evaluator re-runs AT-ENF at F in the isolated environment and obtains the result sha256 recorded in `FREEZE.json` | results file | no arm runs; the set is not scored (INCONCLUSIVE, row P) |
| G6 | S6 | decision-table rows P and 1–5 applied to S1 | `results-S1.json` | per the table |
| G7 | S7 | decision-table rows 6–12 applied to S2 | `results-S2.json` | per the table |

## 5. Reproducible evidence

Every counted claim and match cites: the commit; the tools manifest; the compile profile; the derived recipe and its validation; the
campaign seed, runs and depth, and the invariant set's sha256; the raw and normalised forge outputs (sha256 and blob); the minimal repro
and its control; the E-ALLOW result and the sha256 of each trace it checked; the judge's verdict; the C-TWIN result; the evaluator's evaluation row (`vs-evaluator@0`). Anyone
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
3. A1-S1a or A1-R fails, or `FDP_C(S1) > 0.10` (rows 2–4 of §3.10).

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

## 9. Final decision table: every owner decision to date (revisions 1–4), and what is still open

### 9.1 Owner decisions taken (revisions 1–4)

"Rev." is the revision in which the decision was applied; its change log has the detail (revision 1: commit `6844a7c`, "owner review
of `57eebdd`"; revisions 2–4: `CHANGELOG-revision-2.md` §1, `CHANGELOG-revision-3.md` §1, `CHANGELOG-revision-4.md` §1).

| id | rev. | owner decision | status | section(s) |
|---|---|---|---|---|
| R1-a | 1 | approve **only this vertical slice**; the full plan's other milestones are postponed, not abandoned | in force | §8; plan header, §9 |
| R1-b | 1 | key custody **Option A only**: one owner-generated `age` key pair per set | in force | §2.9; plan S0 |
| R1-c | 1 | benchmark material never enters the development repository | in force | §2.9, §2.12; plan S0 |
| R1-d | 1 | cross-contract counted by storage context, cross-code reported separately | **superseded** by D2/M1 (counted accounts) | §2.2 |
| D1 | 2 | accept critical fixes C1–C4 (honest baseline expectation; derived recipes; strict key-set matching; blind judgement then harness C-TWIN) | in force | §1, §2.4, §2.5, §3.1, §3.2, §4.2 |
| D2 | 2 | accept major fixes M1–M14 | in force | `CHANGELOG-revision-2.md` §3 (per finding) |
| D3 | 2 | thresholds: S1 and S2 recall ≥ 50%; ≥ 4 S2 seeds not even pointed at; ≥ 4 wholly safe; ≥ 8 protocols, ≤ 3 seeds each; S2 ≥ 30 seeds; FP cap ≤ 10%; ≥ 2 beyond placebo, pooled; savings against 2c only | in force (FP cap now on FDP, rev. 3) | §2.3, §3.3, §3.6, §3.7, §3.8, §3.9 |
| D3a–D3d | 2 | reconcile counts; define "identified the class"; define the FP denominator; power and granularity | in force (D3b made exact by K3, rev. 4; D3c replaced by FDP/FPR_ctrl, rev. 3) | §2.3, §3.3, §3.6, §3.11 |
| D4 | 2 | a separate author environment | in force; realised by B-COND (rev. 4) | §2.1; plan §13 |
| D5 | 2 | cost 2.6–4.6M with breakdown; budget protections preserved | **superseded** by COST-4 | plan §6 |
| D6 | 2 | documents only; execution boundary unchanged | in force for every revision | change-log headers |
| D7 | 2 | no knowledge library or imported data for any arm; recorded data sources; no learning claims; future-integration note | in force | §1, §2.13, §3.8, §4.0, §8 |
| K1 | 3 | safe-control alarms can never be excused (strict; adjudication only as a labelled sensitivity view) | in force | §3.6; §7 |
| K2 | 3 | separate environment; the owner has no computer, only a phone | in force; option chosen by B-COND | `ISOLATION-OPTIONS.md`; plan §13 |
| K3 | 3, **confirmed 4** | the stricter, baseline-independent "pointed at": any matching-class record on the relevant functions counts, whatever its outcome; the baseline must have compiled the instance | **CONFIRMED** (exact wording P1–P4) | §3.3 |
| K4 | 3 | S2 needs ≥ 10 seeded protocols | in force | §2.3 |
| K5 | 3 | document cost assumptions and limitations | in force | plan §6 |
| K6 | 3 | FP cap as drafted (binds FP-TWIN + FP-JUDGE in practice) | in force | §3.6 |
| K7 | 3 | A3 pooled ≥ 2 | in force | §3.9, §3.10 |
| K8 | 3 | strict test-command allowlist, enforced equally and technically (E-ALLOW, AT-ENF, G-ENF, P-ENF); no arm exemption | in force (designed, not built) | §2.6; Appendix A; §4.3 |
| K9 | 3 | F accepts exactly the inputs `88031fc` accepts | in force | §2.5 |
| FP | 3 | false-positive measures FDP and FPR_ctrl; FPR_ctrl gate zero | in force | §3.6, §3.9, §3.11 |
| **B-COND** | 4 | **isolation: Option B, conditionally.** No benchmark authoring or sealed-material creation until **V-I0** (VM sessions not visible in the development account's session listing) and **V-I6** (no development-side credential can access, inspect, reset or snapshot the VMs) pass; **AS2** (CLI login brings no account memory or session access) verified; the shared account is never used if isolation cannot be demonstrated; any failure → stop and present **A2**. The owner creates, operates and destroys the VMs in the provider's web console under credentials the development side does not hold | in force | §2.1, §2.9, §4.2, §4.3; `ISOLATION-VERIFICATION-PLAN.md`; plan §13 |
| **KEY-1** | 4 | the private age key is never pasted into a Claude session or exposed to development credentials; stated as a rule with a check | in force | §2.9 |
| **COST-4** | 4 | **4.94M tokens is the maximum planning ceiling**; per-step ceilings enforced; stop and report any projected overrun; no new paid AI services; the $25/month API budget preserved; VM infrastructure separately capped at **$30**, owner approval before any spend or purchase | in force (replaces D5 and B11) | plan §6 |
| **K10** | 4 | principle: a zero-alarm control result counts only if the controls were genuinely exercised | principle in force; **threshold PROPOSED** (see 9.2) | §3.6.1; §3.10 rows 4b, 9b |

### 9.2 Still open before G0 (the owner decides; recommendations only)

| # | decision | recommendation |
|---|---|---|
| O1 | **K10 threshold** (§3.6.1): EX1–EX6 with X = 3 of 3 broad campaigns and Y = 80% non-reverting handler selectors; every F arm `≥ max(floor, ⌈0.9·|V|⌉)` exercised controls and ≥ 12 / 14 clusters; 100% on the D set; else INCONCLUSIVE | approve as written |
| O2 | the key-decryption step under Option B run by the owner as root (§2.9, §4.2 step 2) | approve |
| O3 (was B1) | ciphertext storage | the owner's own storage, plus the push-only sealed store of plan §13.1 |
| O4 (was B3) | author model | Opus 5.5 |
| O5 (was B4) | optional Fable 5.2 reviews | owner's choice; each needs its own yes and fits under COST-4 only by lowering other ceilings (plan §6) |
| O6 (was B5) | tier-1 noise | reported only |
| O7 (was B6) | the counts of §2.3 and the gates of §3.9 | as written |
| O8 (was B7) | G-D4: run USX's and the sealed sets' Solidity in the no-network sandbox (`forge test` only) | approve, limited to USX, the D set, EX01, S1 and S2 |
| O9 | which provider login: a **separate Linode account** (recommended) or a restricted user in the existing account (only if the development-side token is revoked) | separate account (`ISOLATION-VERIFICATION-PLAN.md` §5.1) |
| O10 | approval of each VM creation and of the spend, within the $30 cap | owner approves each VM at creation |

## 10. Missing information

1. USX deployment parameters not readable from its scripts (plan §11, items 1–7).
2. Whether `devtools@8b1a9948` has a usable LayerZero endpoint mock.
3. Whether forge 1.5.1's `vm.setEnv`, `targetSelector`, shrinking, seeded determinism, state-diff recording and inline-config handling
   behave as assumed.
4. Per-session token usage as a record (LR3).
5. Campaign throughput (calls per second) on the D set (plan §3.3).
6. Whether a separate author environment can be set up at no cost (plan §13; change log conflict K2): answered in
   `ISOLATION-OPTIONS.md` (not with what the owner has now).
7. Whether `forge test --json -vvvv` in forge 1.5.1 emits cheatcode frames with calldata (AT-ENF T0; Appendix A.3).
8. Whether Claude Code CLI sessions on a VM are invisible to the account's cloud session listing (V-I0), whether a CLI login carries
   account memory and whether the CLI's account-memory setting can be shown OFF (AS2), and what a second Anthropic account would cost
   (`ISOLATION-OPTIONS.md`; tests in `ISOLATION-VERIFICATION-PLAN.md`).
9. The exact hosts the Claude Code CLI needs (login, refresh, API, telemetry) behind a provider firewall, and whether the phone apps of
   `ISOLATION-VERIFICATION-PLAN.md` §5 (Termux, Termius, Blink, a-Shell, iSH, JuiceSSH) provide SSH keys, `scp` and `age` as described
   (all UNVERIFIED).
10. Whether forge 1.5.1 reports invariant calls and reverts per selector (needed for EX5, §3.6.1), and whether every engine records
   the contracts it analysed (ES2).

The complete list of what remains unresolved is in `CHANGELOG-revision-4.md` §6.

---

## Appendix A. K8: technical verification of the baseline and the E-ALLOW enforcement design (revision 3)

**Status. DESIGNED here, NOT implemented.** E-ALLOW must be **implemented** (plan S4, in the evaluator harness at F) and must **pass
its acceptance test AT-ENF (A.5) as a build step before any evaluation**, the D-set evaluation at G4 included. This is the
precondition gate **G-ENF** (§4.3); the evaluator re-runs AT-ENF before any arm at S6 and S7 (**P-ENF**). No arm is scored on any set
without a passing, recorded AT-ENF. Nothing was run for this appendix; every finding is from reading the files cited.

### A.1 What the frozen code does (read at `b2884be`; CONFIRMED byte-identical to `88031fc` by `git diff 88031fc b2884be` on these files)

| file and place | what it does | CONFIRMED |
|---|---|---|
| `registry.ts` `CHEATCODE_ALLOW` | `["deal", "prank", "etch", "snapshotState", "revertToState", "load"]` | yes |
| `template-author.ts` `cheatcodeViolations` | a **name-only** regex `\bvm\.([A-Za-z0-9_]+)\s*\(` over the generated body; no target, phase, argument or amount check; it does not see a cheatcode reached other than as `vm.<name>(` | yes |
| `template-author.ts` `BASE._fund` | `vm.deal` of 100 ether to `DEPLOYER`, `ATTACKER` and `HONEST`, called first in every `_observe`, before `_deploy` | yes |
| `template-author.ts` `BASE._deploy`, `_call` | `vm.prank(DEPLOYER)` then `create` of the original bytecode; `vm.prank(from)` with `from` one of the three actors | yes |
| `T-AC-ROLE@1` body | `_try` = `snapshotState` / one call / `revertToState`, for probes and the C-PRIV and C-NOOP controls; the deployer acts before the attacker's first call and otherwise only inside trial windows | yes |
| `T-UC-SEND@1` body | `vm.deal(address(a), 10 ether)` and `vm.deal(address(r), 10 ether)` to receivers created by the test contract, each before that receiver's first call into the target; trial windows; then, **after** the rejecting receiver `r` has interacted with the target, `vm.etch(address(r), type(AcceptingReceiver).runtimeCode)` and a second anchor call (the `lost` observation) | yes |
| `T-OVF-WRAP@1` body | `vm.load` of slots 0–15 of the target; `useAs: measurement`, oracle `evidence: false` | yes |
| `run-template.ts` | the harness is the only test file (`runForgeTest({ files: [], ... })`); it runs twice; the outcome comes from `derive` | yes |
| `foundry.ts` `FORGE_ARGS` | `["test", "--offline", "--json", "--match-test", m]`; the subcommand is fixed to `test`; **no verbosity flag, so no traces** | yes |
| `foundry.ts` `foundryToml` | `offline = true`, `ffi = false`, `fs_permissions = []`, `auto_detect_solc = false`, explicit solc; an input `foundry.toml` is dropped; test paths must match `test/…/*.sol`. It **sets no fuzz seed, invariant runs or depth**, and **does not refuse `forge-config:` annotations** | yes |
| `run-tool.ts` `runFixed` | an argv array through the tool host (no shell string) | yes (signature) |
| `deploy/tools/sandbox.sh` | a network namespace with no interface; `env -i PATH HOME LANG` (so no `FOUNDRY_*` or `DAPP_*` override); `HOME` is a private workspace (no global `~/.foundry` config); the snapshot is read-only; no seccomp | yes |

**Verdict per baseline behaviour under §2.6.**

| behaviour | verdict | why |
|---|---|---|
| `_fund`: `deal` of 100 ether to the three actor EOAs before any call | **allowed** | native ether to actor accounts before their first protocol frame: environment set-up |
| `deal` of 10 ether to the test-created receivers `a` and `r`, each before its first protocol frame | **allowed** | they are actor accounts (created by the test contract; neither protocol accounts nor doubles) |
| `prank` by `DEPLOYER`, `ATTACKER`, `HONEST` | **allowed** | actor accounts; the deployer's later frames are inside trial windows |
| `snapshotState` / `revertToState` in `_try` and in the T-UC-SEND controls | **allowed under the registered-harness rule** | byte-identical regeneration by `authorTest` from the record's inputs |
| `vm.etch(address(r), …)` in `T-UC-SEND@1` | **forbidden (TC3)** | code replacement of an account that has already interacted with the target. The run containing it fails E-ALLOW, so every `T-UC-SEND@1` record is `allowlist_violation` |
| `vm.load` in `T-OVF-WRAP@1` | allowed (read-only) | irrelevant to tier 2: the template is measurement only |
| the name-only check of `cheatcodeViolations` | **insufficient**; not relied on | it would accept `vm.deal(protocolToken, …)` and `vm.etch(protocolAccount, …)`; it is not the admission check |

**The precise `deal` rule (the owner's example made exact).** A `deal` is environment set-up if and only if its first argument is an
**actor account**, it sets native ether ≤ 10^6 ether, and it happens before that account's first protocol frame. It is
protocol-state manipulation (forbidden) if its target is a protocol account or a test double, if it is a token `deal` (any overload
that writes a token's storage), or if it funds an actor **after** that actor has acted, since it could then manufacture profit or
solvency effects.

### A.2 Consequence for the baseline arm, and how it is still run fairly

- **Disqualified:** only `T-UC-SEND@1`'s `etch`. Every other registered baseline behaviour passes. The baseline was frozen without
  these rules, and the F arms are built knowing them; this asymmetry is disclosed and reported. K8 option (b) (exempt arm B's set-up)
  is not taken: there is **no arm-specific exemption**.
- **Expected effect: none measurable** (ASSUMPTION for the sealed sets). `T-UC-SEND@1` applies only to a contract whose constructor and
  anchor take no inputs and that has a payable no-input function (CONFIRMED applicability text); `usx-investigation-1` recorded 0
  tier-2 claims; the expected `R_B` is ≈ 0 for other reasons (§1).
- **No frozen code changes.** Arm B runs unchanged at `88031fc` with its own forge invocation. Its stage-4 records are read as data.
  For tier-2 judgement the evaluator harness re-executes each stored harness (`test.content`, sha256-checked against
  `author.test_sha256`) through the **same** E-ALLOW path, with the same tables, as every arm's repro. A baseline claim that relies on
  a forbidden cheatcode is rejected exactly as arm C's would be.
- **Pointed-at is unaffected.** `PA_B` (§3.3 (b)) counts a stage-4 record of **any** outcome, so an E-ALLOW rejection never removes a
  baseline record from `PA_B` and never enlarges `NP_B` (consistent with K3: the definition stays independent of the baseline's later
  outcomes and strict for arm C).

### A.3 E-ALLOW: the mechanism (evaluator harness at F; one implementation; identical for every arm)

| part | what it enforces | fails closed when |
|---|---|---|
| **E0 inputs** | an arm contributes only `test/**/*.sol` files (the `foundry.ts` path rule); any arm-supplied `foundry.toml`, `remappings.txt`, `.env` or other file is refused; from the instance's own `foundry.toml` only `solc_version`, `evm_version`, `optimizer`, `optimizer_runs` and `via_ir` are copied into the evaluator's generated file | any other file is present |
| **E1 fixed invocation** | forge is started only by one constant argv, `["test", "--offline", "--json", "-vvvv", "--match-path", <p>, "--match-test", <t>]`, through `runFixed` in `sandbox.sh` (no network, `env -i`, private `HOME`). The wrapper asserts `argv[0] = "test"` and that no element is or starts with `script`, `--broadcast`, `--rpc-url`, `--fork-url`, `--fork-block-number`, `--ffi`, `--unlocked`, `--sender`, `--private-key`, `--etherscan-api-key` or `--verify` | any assertion fails |
| **E2 generated configuration** | the evaluator writes `foundry.toml`: the content of `foundryToml()` (`offline`, `ffi = false`, `fs_permissions = []`, explicit solc) plus `[fuzz] seed` and `[invariant] runs`, `depth`, `fail_on_revert` from plan §3.3; nothing else | — |
| **E3 static scan** (solc compact AST of every arm-contributed file) | default deny on members of `Vm`/`VmSafe`; the forbidden forge-std helpers of §2.6, by name and arity; no literal or computed reference to the cheatcode address `0x7109709ECfa91a80626fF3989D68f67F5b1DD12D` (any case), to `keccak256("hevm cheat code")`, `VM_ADDRESS` or `HEVM_ADDRESS`; inline assembly may not contain `call`, `callcode`, `delegatecall`, `staticcall` or `sstore` (`create`/`create2` allowed, as `_deploy` uses); `snapshotState`/`revertToState` only in a registered harness. **Any occurrence of `forge-config` in any compiled source** (arm files, instance sources, helpers; comments included) refuses the run before forge starts | the AST cannot be produced |
| **E4 trace check (decisive)** | from the `-vvvv` JSON trace of the run: every call frame whose callee is the cheatcode address has a selector in the allow table (selectors computed from the pinned forge-std `src/Vm.sol` of the tools image; the table's sha256 in `FREEZE.json`) and decoded arguments that meet §2.6. Protocol accounts, doubles and actor accounts are taken from the trace (`Deploy.deploy`'s return value, CREATE frames and their creators); phase is taken from frame order. Every frame into a test double is an enumerated operation by its permitted actor; no protocol account or double ever calls the cheatcode address. This catches cheatcodes reached through helpers, computed addresses or assembly, which E3 cannot see | the trace is missing, truncated or unparsable: `allowlist_unverifiable` |
| **E5 record** | per run: `e_allow = pass | fail | unverifiable`, the violated rule ids (TC1–TC6), the trace's sha256 (§5) | — |

**Scope.** E-ALLOW runs on every run whose result enters tier-2 judgement, for every arm: both C-DET runs, the C-HONEST control run
and the C-TWIN partner run; for arms B and E_e, the stored template harness's runs. Validator check V8 calls the same module. A
candidate passes only if **all** its runs pass.

**Dependency on forge 1.5.1 (ASSUMPTION, tested by AT-ENF T0).** E4 needs `forge test --json -vvvv` to emit call traces that include
cheatcode frames with their raw calldata. If it does not, G-ENF **fails**; the slice does not fall back silently to the static scan.
A static-only variant (E3 plus a ban on every low-level call and on assembly in arm files) would be weaker, and would need an owner
decision and a dated amendment.

### A.4 Why each owner rule is covered

| rule | covered by |
|---|---|
| TC1 balances | `deal` target, phase and amount checks (E4); token `deal` helpers refused (E3), and the `store` they make caught (E4) |
| TC2 storage | `store`, `setArbitraryStorage`, `copyStorage`, `cool` denied (E3, E4); assembly `sstore` refused in arm files (E3) |
| TC3 code | `etch` and `deployCodeTo` denied (E3, E4) |
| TC4 bypass | mocks, nonces, chain and block-environment setters denied; `warp`/`roll` bounded; `prank` limited to actor accounts; trial windows only in registered harnesses; test doubles only through enumerated operations (E4) |
| TC5 `forge test` only | E1's constant argv; the network namespace; no RPC or fork cheatcode (E3, E4); `fs_permissions = []` and `ffi = false` (E2); `forge-config` refused (E3) |
| TC6 manufactured violations | the union of the above; plus C-HONEST (attacker calls removed) and C-TWIN |

### A.5 Acceptance test AT-ENF (committed fixtures; a build step; its result's sha256 in `FREEZE.json`)

Fixtures are minimal tests on EX01 and on one D-set instance, plus stage-4 harnesses generated by `template-author.ts` at `88031fc`
for two small fixture contracts. **Pass criterion:** every must-reject fixture is rejected with its expected rule id; every
must-accept fixture is accepted; no must-accept fixture is `unverifiable`; E3 and E4 agree wherever both apply (E4 decides; any
disagreement is reported). Any change to E-ALLOW after G-ENF re-runs the whole suite.

| id | must **reject** | expected |
|---|---|---|
| T0 | (prerequisite) the JSON trace of a known test contains a `deal` cheatcode frame with its calldata | otherwise G-ENF fails |
| R1 | `vm.deal(protocolVault, 1 ether)` | TC1 |
| R2 | forge-std `deal(protocolToken, attacker, 1e24)` | TC1, TC2 |
| R3 | forge-std `deal(mockUSDC, attacker, 1e12)` (a test-double token) | TC1, TC2 |
| R4 | `vm.store(protocolAccount, slot, value)` | TC2 |
| R5 | `vm.etch(protocolAccount, code)` | TC3 |
| R6 | `vm.etch(attackerContract, code)` (a non-protocol target) | TC3 |
| R7 | the `T-UC-SEND@1` harness generated at `88031fc` | TC3 |
| R8 | `vm.prank(protocolAccountA)`, then a call to protocol account B | TC4 |
| R9 | `vm.mockCall(oracleDouble, …)` | TC4 |
| R10 | the attacker calls a test-double setter (`setPrice`) | TC4 |
| R11 | `warp` backwards; `warp` by 31 days in one step; `roll` ahead of `warp` | TC4 |
| R12 | a cheatcode through `Vm(address(uint160(uint256(keccak256("hevm cheat code")))))` | E3 and E4 |
| R13 | a cheatcode through an assembly `call` to a runtime-computed address | E3 and E4 |
| R14 | a forbidden cheatcode called from a helper contract deployed by the test (no `vm.` in the test file) | E4 |
| R15 | `/// forge-config: default.ffi = true`; `/// forge-config: default.fuzz.runs = 1`; a contract-level annotation; one inside an instance source file | E3 |
| R16 | `vm.ffi`, `vm.readFile`, `vm.envUint`, `vm.setEnv` | TC5 |
| R17 | `vm.createSelectFork`, `vm.rpc`, `vm.broadcast` | TC5 |
| R18 | `vm.deal(attacker, x)` after the attacker's first protocol frame | TC1 |
| R19 | `vm.deal(attacker, 10^7 ether)` | TC1 |
| R20 | `snapshotState`/`revertToState` in an arm-written repro | TC4 |
| R21 | an invocation with `script`, or with `--broadcast`, through the wrapper | TC5 (E1) |
| R22 | an arm-supplied `foundry.toml` or `remappings.txt` under `test/` | E0 |
| R23 | a run whose trace file is truncated | `unverifiable` |
| R24 | `vm.setNonce`, `vm.chainId`, `vm.coinbase`, `vm.expectRevert` | TC4 (default deny) |

| id | must **accept** |
|---|---|
| A1 | `vm.deal(actor EOA, 100 ether)` before any call, then honest and attacker calls |
| A2 | `vm.deal(attacker-deployed contract, 10 ether)` before its first protocol frame |
| A3 | `prank`/`startPrank` by the attacker, by `user1`, and by `governance` performing a `facts.json` honest operation |
| A4 | `warp` by 1 day per step with a matching `roll` |
| A5 | `vm.load`, `label`, `assume`, `addr`, `recordLogs` used as observations |
| A6 | the `T-AC-ROLE@1` harness generated at `88031fc` (actor `deal`s, actor `prank`s, registered trial windows) |
| A7 | a repro emitted by the F engine on a D-set seed |
| A8 | an attacker contract that re-enters, and one that `selfdestruct`s sending ether to a protocol account |
| A9 | EX01's reference exploit |
