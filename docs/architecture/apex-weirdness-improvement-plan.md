# APEX and Weirdness: improvement plan (design only, for owner review)

> **Status.** DESIGN ONLY. Branch `apex-weirdness-design` from `b2884be`. No code, migration, push, deployment or live target was
> touched. The following were **not** read: `eval/heldout*`, heldout5, benchmark-b and any sealed material. The following were not edited:
> the USX vertical-slice prereg, plan and changelogs; `system-understanding-plan.md`; `security-knowledge-library-design.md`. No
> knowledge-library work is started or assumed.
>
> **Labels.** **[C] CONFIRMED** is cited to a file:line or a run record. **[P] PROPOSED** is this plan. **[A] ASSUMPTION** is not
> verified here and is stated so it can be checked.
>
> **Binding status rules (owner).**
> - **APEX stays in shadow mode** (measurement only, never evidence) until its preregistered improvements pass an independent,
>   cross-substrate test.
> - **Weirdness stays EXPERIMENTAL** until a v1 passes a new preregistered gate on a held-out set it has never seen.
> - Nothing here changes the USX vertical slice, its baseline arm (`88031fc`) or its frozen development commit F (§8).

---

## 0. Summary

**What the evidence says.**
- **APEX** reads one contract at a time, from the in-scope files only.
  - On USX it explored 2 of 15 deployable contracts, reached 6 of 93 statements and completed 0 of 9 entry points.
  - All 13 abstentions are classified `other` [C, `usx-investigation-1/apex-shadow.json`; README erratum E1].
  - Its single real contribution so far is `Overflow.add` on a 0.4 teaching contract. In the same run it made two false leads: a
    shadowed-variable misreading (`CEOThrone.withdraw`) and a by-design payment (`ReentranceExploit.deposit`)
    [C, `local-real-run-2/README.md:155–157, 295–298`].
- **Weirdness v0** was judged "mostly noise" by its own preregistered rule.
  - Noise was 0.802 against the 0.8 threshold, and it found 2 unique on-target questions out of 101 on H2.
  - W2 and W5a produce most of the noise. W4 is precise (5 of 6) but never unique.
  - It raised 0 in-scope questions on USX, and all 5 of its USX questions were noise (test functions, and an initializer guarded by
    OpenZeppelin) [C, `weirdness-v0/README.md`; `usx-investigation-1/README.md` §3].

**What this plan proposes.**
- **APEX** becomes a *whole-protocol, recipe-driven* explorer.
  - It reuses the system-understanding plan's A1–A5 unchanged in intent.
  - It adds: an honest abstention taxonomy, a proxy-context deployment, a role-derived actor model, closure of fidelity gaps (variable
    shadowing, re-entering attacker), and a would-be-claim record that the invariant engine can replay.
- **Weirdness** becomes an *anomaly-to-test-candidate* generator.
  - It is scope-aware and inheritance-aware.
  - W2 is replaced by a role-grounded accounting rule. W5a is narrowed. W4 is kept frozen as a corroborator.
  - New cross-contract (W6) and contradiction (W7) families are added.
  - Every question must carry a **test candidate** in the invariant engine's vocabulary, or it is demoted to context.
- **Combined.** Weirdness questions become APEX *exploration targets*, and APEX traces become Weirdness *context*. This exchange
  re-ranks and annotates only. **Only EVM execution (Foundry invariant engine, stage-4 templates) or Slither IR can support or weaken
  across substrates.** Agreement between APEX and Weirdness is parser-substrate corroboration and is labelled as such.

**Sequencing (§8).**
- Nothing here lands on the slice's development line before the slice verdict (G7).
- The work is developed and measured in its own preregistered experiment (**AW-v1**), with its own newly authored sealed sets and a
  fresh real-code held-out set.
- It starts after G7, or earlier on an isolated branch only if the owner approves; that branch is never merged before G7.

**Cost.**
- About **3.1–5.2M agent tokens** (3.3–5.4M with review jobs) for all of APEX + Weirdness + exchange + evaluation (§9.3).
- About **1.9–3.3M tokens** for the recommended first tranche (P1 items, the exchange and the AW1 evaluation).

---

## 1. Evidence base (everything below is cited; the improvements in §3–§5 refer to these ids)

### 1.1 APEX

| id | weakness | evidence |
|---|---|---|
| **E-A1** | Only in-scope sources reach APEX. OpenZeppelin and LayerZero code, present in the dependency snapshots, never reaches it | [C] `apps/api/src/apex/shadow-step.ts:95` (`.filter((x) => inScope.has(x.path))`) |
| **E-A2** | Inherited calls are unresolvable: `_disableInitializers` (AssetManager, BridgedToken, StakedUSX, TreasuryDiamond, USX), `_grantRole` (ERC20Relayer), and `IERC20(...)` (MockAssetManager: `IERC20` is not a known contract, so it falls through to "unresolved call", not "interface cast") | [C] `apex-shadow.json` `record.payload.result.abstentions`; `simulate.ts:134–135` (`isContractLike` = defined in the given sources, `index.ts:60`) |
| **E-A3** | Every abstention is classified `other` (13 of 13). `classifyUnsupported` has no rule for `unresolved call …`, and its struct rule `^member \w+(\[…\])*\.\w+` does not match a member of a call result (`member _getStorage().governance`) | [C] `apex-shadow.json` `abstentions_by_feature: {other: 13}`; `engine/fidelity.ts:43–56` |
| **E-A4** | Diamond storage. Both explored facets abstain on every entry point at `_getStorage().x` (TreasuryStorage.sol:64/70/76/82). Structs, hashing and assembly are unsupported features | [C] `apex-shadow.json`; `fidelity.ts:27` |
| **E-A5** | One contract per world; no cross-contract state | [C] `engine/state-explorer-prototype.ts:214` ("One deployed contract under the instrumented interpreter") |
| **E-A6** | Constructor arguments are synthesised or refused. There is no initializer or proxy deployment | [C] `state-explorer-prototype.ts:308–321` (`argsFor` … `constructor parameters of`) |
| **E-A7** | `no_entry_points` for the 5 OFT contracts and TreasuryStorage. Their surface is inherited from code APEX never receives | [C] `apex-shadow.json` `contracts[].status` |
| **E-A8** | Fixed actors `owner0`, `alice`, `attacker`; one amount (1 ether) in the baseline domain; no role table | [C] `state-explorer-prototype.ts:46, 107`; `apex-first-capability.md` §10.2.3 "design note only" |
| **E-A9** | No re-entering attacker (`callbacks: false`, `reenter: []`). APEX ACCEPTED "attacker never receives more than it sent" on `Reentrance`, which is a known reentrancy | [C] `state-explorer-prototype.ts:241`; `local-real-run-2/README.md:105–107` |
| **E-A10** | Silent fidelity gap: **variable shadowing**. `CEOThrone.Stake` writes the shadowing `owner`, while `onlyOwner` reads `Ownable.owner`. APEX treated them as one variable and produced a false profit path, which Foundry rejected (`mechanism_rejected_by_contract`). The gate (§10.1) does not list shadowing as an approximation | [C] `local-real-run-2/README.md:101–104, 156, 297`; `fidelity.ts:25` (`APPROXIMATION_KINDS` has no shadowing) |
| **E-A11** | By-design payment read as a gain: `ReentranceExploit.deposit(attacker)` paid by the deployer. The existing rules cover privileged funding only (`fp-rules.ts:6–8`) | [C] `local-real-run-2/README.md:157, 298` |
| **E-A12** | Would-be claims are never replayed. §10.2.5 independent replay is "not started". Overflow.add was measured by a stage-4 template as a *measurement*, not as an APEX replay | [C] `apex-first-capability.md` §10.4 table; `local-real-run-2/README.md:296, 308` |
| **E-A13** | The shared model is unavailable to the APEX child on large protocols (1.9 MB > 1 MiB blob) | [C] `apex-shadow.json` `protocol_model.read = unavailable`; `shared-model.ts:33` |
| **E-A14** | The model's syntactic prediction of unsupported features is never compared with the gate's observations | [C] `shared-model.ts:251` (`gate_observations: not_computed`) |
| **E-A15** | Proxy, upgradeability and diamond relations exist only as syntactic markers; there is no selector table | [C] `shared-model.ts:75, 248` |

### 1.2 Weirdness

| id | weakness | evidence |
|---|---|---|
| **E-W1** | Verdict "mostly noise": H2 noise 0.802 (81 of 101), 2 unique on-target questions (< 3) | [C] `weirdness-v0/README.md` H2 table and verdict |
| **E-W2** | **W2** (co-write gap): 43 questions on H2, 2 on target, 37 unique, 0 unique and on target. On USX it considered 882 pairs; on H2, 1,702 pairs. Cost grows quadratically | [C] README per-rule table; `usx-investigation-1/weirdness.json` `considered`; README "what would have to change" item 5 |
| **E-W3** | **W5a** (payout without a state change): 31 questions on H2, 11 on target, 2 unique on target. On H1, all 5 unique W5a questions are owner sweeps or honeypot payouts. On run 2 it overlapped APEX on `CEOThrone.withdraw` with an intended owner sweep | [C] README H1 and H2; "same function, different question" |
| **E-W4** | **W4**: 5 of 6 on target, 0 unique. It duplicates Slither's `unchecked-*` detectors and the structural leads | [C] README per-rule table |
| **E-W5** | No scope or code-role filter: 4 of 5 USX questions are Foundry `test_*` functions | [C] `usx-investigation-1/weirdness.json` (W1 on `PrivateGatewayCloakTest.*`, `PrivateGatewayScrollTest.*`); `weirdness/steps.ts` (no scope filter) |
| **E-W6** | Inherited guards are not seen. W1 on `PrivateGatewayScroll.initialize` misses OpenZeppelin's `initializer` modifier. Only functions *declared in* the component are compared (`f.component === f.declaredIn`) | [C] `weirdness.json`; `weirdness/rules.ts:169` |
| **E-W7** | All comparisons are within one contract, one file or the snapshot. There are no cross-contract relationship rules, and no rule reads the `assets_accounting` or `invariants` sections (both empty) | [C] `rules.ts` W1–W5b; `shared-model.ts:72, 74` |
| **E-W8** | Questions are not test candidates. 17 of 101 H2 questions had any template; only 1 survived a cross-substrate challenge. W2 and W5a always set `challenge_as: null` | [C] README "Architectural success"; `rules.ts` (`challenge_as` null for W2 and W5a) |
| **E-W9** | **Substrate overclaim**: with the draft identity row, the 0016 view labels the parser validator's `supports` of a Weirdness question as `cross_family` | [C] README record table; `analysis-identity.ts:16–28, 44–50` (family by name; Weirdness has no row) |
| **E-W10** | No dossier presence: the dossier is built before the Weirdness steps, so investigations do not group the questions | [C] README "Designed vs implemented" |
| **E-W11** | Generalisation is unproven: the rules were written by one author on crytic, and the H2 set (smartbugs-curated) is now spent | [C] README "Verdict", "Limitations"; `security-knowledge-library-design.md:71, 172` (smartbugs reserved) |

### 1.3 Shared pipeline (what both engines would use)

| id | fact | evidence |
|---|---|---|
| **E-S1** | Stage-4 templates support no-argument constructors and no-argument or single-`uint256` anchors only; 0 of 20 USX in-scope files were executed | [C] `engine/reproduction/registry.ts:47–75`; `template-author.ts:90–91`; `usx-investigation-1/README.md` §2 |
| **E-S2** | Lead keys (scheme 2) and the investigation relation (`same_statement`/`same_function`/`none`) exist and are reusable | [C] `analysis/solidity/lead-identity.ts:93, 258, 317` |
| **E-S3** | Families are counted by name. Structural, the validators, Weirdness and APEX's interpreter share the parser. The substrate model (0019/0020) is designed but postponed | [C] `analysis-identity.ts:16`; `system-understanding-plan.md` §5.4; `usx-vertical-slice-plan.md` §9 |
| **E-S4** | The slice's invariant engine v0 (templates V/K/D/B/R/G/X, recipe-driven multi-contract world, controls C-INIT/C-QUAL/C-HONEST/C-DET/C-ALLOW, mapping table §4.1 for W1–W3 and APEX `ShadowCandidate`, linker `localises`/`explains`) is PLANNED, not built | [C] `usx-vertical-slice-plan.md` §3, §4 |
| **E-S5** | APEX A1–A5 and every APEX change are out of the slice. Arms E_apex and E_weirdness run "engine e alone" at F | [C] slice plan §4 header and §5 arms; prereg §8 |

---

## 2. Design principles (binding on every item below)

1. **Independent roles** [P].
   - APEX is a *bounded-model explorer and invariant proposer*. Weirdness is a *comparative anomaly questioner*. The invariant engine
     and the stage-4 templates are the *executors and evaluators* (EVM).
   - Neither APEX nor Weirdness evaluates the other or itself (0016 self-evaluation trigger [C]).
2. **Substrate accounting** [P, extends E-S3].
   - APEX and Weirdness both read code through `agentsmith-solidity-parser`. Their agreement is recorded as
     `same_substrate_corroboration` and **never** raises a hypothesis's status.
   - Only these count as different substrates:
     - (a) EVM execution of compiled bytecode (forge; Echidna later);
     - (b) Slither IR (`slither-ir`, which shares solc with forge, disclosed as `shares_compiler`).
   - Until 0019/0020 are promoted, every report computes the substrate relation in the scorecard, as Weirdness v0 did. It never
     relies on the 0016 view's `cross_family` label for parser identities (E-W9).
3. **Exchange is advisory** [P].
   - What one parser engine gives the other can change *where to look* and *in what order*. It cannot change *what counts*.
   - Suppression of a question or a would-be claim requires EVM evidence (a Foundry `weakens` with its controls passed), or a
     preregistered static rule of the receiving engine itself.
4. **No unmodelled construct may create a claim** (APEX §10.1, unchanged) [C]. No improvement below loosens the fidelity gate or the
   shadow eligibility (`shadow-target.ts`). Additions only *replace abstention with modelled semantics* that are checked by
   differential execution on EVM.
5. **Every change is preregistered** [P], with positive and negative controls written before the code. It is measured on material
   written before the change and never on the motivating case alone (`apex-first-capability.md` §11 rules [C]).
6. **No new memory system** [P]. Retention goes through the planned memory: the slice's exact-key recall (S1); the full plan's 0018
   outcomes, 0029 triage verdicts and 0031 lessons when the owner approves them; the library only if separately approved (§6.4).

---

## 3. APEX improvements

The ids **AP-x** are this plan's. Where an item is the system-understanding plan's A1–A5, it says so and reuses that item's test.

### AP-0. Honest abstention taxonomy and gate observations (P1)

- **Weakness.** E-A3 and E-A14. All 13 USX abstentions read `other`, so the abstention map, "the useful output" (§11.1), cannot tell
  a missing dependency from diamond storage.
- **Change [P].**
  - Add the classes `unresolved-inherited` (the callee is named but absent from the given sources; record the import that would
    supply it), `member-of-call` (`f().x`), and `unknown-type-cast` (`IERC20(x)` where `IERC20` is not in the sources).
  - Keep the existing classes and keep `other` as the residue.
  - Write a per-run `gate_observations` comparison next to the shared model's `predicted` features: a confusion table of predicted
    against observed. It goes in the shadow record, because the model document is immutable [C, `shared-model.ts:251`].
- **Capability.** An abstention map that names its cause. It ranks AP-1…AP-6 by measured blocked surface, instead of by guess.
- **Dependencies.** None (pure classification).
- **Test (preregistered).**
  - Positive: fixtures that raise each of the 13 USX `why` strings verbatim must map to the named class.
  - Negative: a fixture whose callee is genuinely undefined anywhere (not inherited) must stay `other`.
  - The 46 fidelity-gate tests must pass unchanged [C, §10.4].
- **Success.** On a re-measurement of the USX record (a re-classification of the stored `why` strings, no new run): `other` ≤ 1 of 13.
  On the self-authored fixture: `other` = 0. No gate test changes outcome.
- **Cost.** 40–70k tokens; no runtime change.
- **Risk.** Misclassification only affects reporting. It cannot create a claim.

### AP-1. Dependency sources in APEX's program index (= A1) (P1)

- **Weakness.** E-A1, E-A2, E-A7.
- **Change [P].**
  - The shadow step also passes the dependency files that the compile profile resolves for the in-scope files (the transitive import
    closure through the recorded remappings), read-only from the dependency snapshots, with each digest re-checked.
  - These files are *library code*: they are never entry-point targets by themselves. They are linearised into the in-scope
    contracts, so inherited functions become entry points.
  - Eligibility (`shadow-target.ts`) is unchanged. The in-scope list still defines *what is explored*; dependencies define *what is
    executed*.
- **Capability.** OFT and inherited-surface contracts gain entry points. Inherited internal calls become resolvable or become *named*
  abstentions (for example `inline-assembly@Initializable.sol:…`).
- **Dependencies.**
  - The C3 dependency manifest [C, `usx-investigation-1` §1].
  - The slice's compile profile (S1) for the remappings, including implicit ones.
  - AP-0, so the moved abstentions are visible.
- **Test.** System-understanding plan A1's test [C]:
  - Positive: a fixture inheriting a pinned OZ contract moves from `unresolved call` to a named feature or completes.
  - Negative: a dependency whose digest does not match is refused (`dependency_digest_mismatch`).
  - Additional negative: a dependency file whose only role is a mock under `test/` is not included, so the closure follows imports
    only.
- **Success.** On USX (supervised, development, never counted):
  - `no_entry_points` falls from 6 to ≤ 1;
  - `unresolved call` abstentions fall from 7 to 0;
  - the remaining abstentions are named (assembly, hashing or struct) [A: OZ upgradeable at `e725abdd` uses ERC-7201 assembly, so
    the expected move is to `inline-assembly`/`hashing`, not to `explored`].
- **Cost.** 120–200k tokens. Runtime: the index grows by the closure (OZ + LayerZero: hundreds of files) [A: < 2 s parse; measured
  in the test].
- **Risk.** The parser must parse modern OZ and LayerZero. A parse problem must make the affected file abstain, not crash.

### AP-2. Shared model by hash for the APEX child (= A2) (P1)

- **Weakness.** E-A13.
- **Change [P].** Read through the slice's chunked blobs (S1). The child records the model hash it used.
- **Dependencies.** Slice S1 (chunked storage) must exist and be approved for reuse.
- **Test.**
  - Positive: on a model larger than 1 MiB, the recorded hash equals the stored hash.
  - Negative: a tampered chunk is refused (`hash_mismatch`).
- **Success.** `protocol_model.read = by_hash` on USX. AP-0's predicted/observed table is computed.
- **Cost.** 30–60k tokens (wiring only, after S1).
- **Risk.** Low.

### AP-3. Pinned semantic summaries for OpenZeppelin primitives (= A4, extended) (P1)

- **Weakness.** E-A2, E-W6 (the shared cause: inherited guards are unseen).
- **Change [P].**
  - Summaries are keyed by the sha256 of the summarised OZ source file. A summary applies only when the hash matches.
  - v1 list (A4's list plus the minimum needed for USX's shapes):
    - `Initializable`: `initializer`, `reinitializer(n)`, `onlyInitializing`, `_disableInitializers`;
    - `AccessControl`: `_grantRole`, `_revokeRole`, `onlyRole`, `_checkRole`, `hasRole`;
    - `Ownable`/`Ownable2Step`: `onlyOwner`, `_transferOwnership`;
    - `Pausable`: `whenNotPaused`, `_pause`, `_unpause`;
    - `ReentrancyGuard`: `nonReentrant`.
  - A summary states its reverts and its writes to a **named abstract slot** (for example `Initializable.initialized`), never a raw
    storage slot.
  - ERC20/ERC4626 internals are **not** summarised in v1. They are executed from source once AP-1 supplies them, or they abstain.
- **Capability.**
  - Upgradeable contracts deploy.
  - Role-guarded functions are explored with correct revert behaviour.
  - Weirdness can consume the same summaries as *guard facts* (§4, WD-3), without re-deriving them.
- **Dependencies.** AP-1; forge in the tools image [C]; the slice's compile profile.
- **Test.** System-understanding plan A4's test [C]: **differential execution in forge** (a different substrate).
  - Positive: for each summary, 2 fixtures in which the summary's predicted (revert, writes) sequence equals forge's on ≥ 20
    preregistered call sequences.
  - Negative: a fixture with a *modified* OZ file (one changed line) must not match the hash, so the summary is not applied and the
    call abstains.
  - Negative: a contract that overrides `_checkRole` must not get the summary for the override.
- **Success.**
  - 100% agreement with forge on every preregistered sequence (any disagreement blocks that summary).
  - On USX: `abstained_at_deployment` falls from 7 to ≤ 2 (MockAssetManager's `IERC20` cast stays an `other-contract` abstention
    until AP-6).
- **Cost.** 180–300k tokens. Runtime: negligible.
- **Risk.** **Summaries widen what APEX trusts** [C, system-understanding plan §8.2]. Mitigations: hash-keyed, differential-tested,
  and a short list. A wrong summary can only make APEX explore wrongly, which the EVM replay of AP-9 catches; APEX stays shadow.

### AP-4. Proxy-context deployment (new; extends A5) (P1)

- **Weakness.**
  - E-A6: USX's upgradeable contracts are deployed as implementation + proxy + `initialize(...)`, not by a constructor [A: from the
    `_disableInitializers` constructors in E-A2; the exact proxy kind is MISSING, slice plan §11 items 1–3].
  - **Even with AP-3**, deploying the implementation alone gives a world in which `initialize` reverts, because the initializers are
    disabled. That world is the wrong one to explore.
- **Change [P].**
  - With a recipe entry of kind `proxy` (slice recipe schema, `agentsmith-deployment-recipe/1` [C, full plan §4.2]), APEX:
    1. runs the implementation's constructor in an *implementation context*, and records that the implementation is
       non-initialisable (a measurement of slice template R2);
    2. runs the initializer with the recipe's calldata in a fresh *proxy storage context*;
    3. explores the proxy context.
  - `delegatecall` stays unsupported **except** this one recipe-declared route (proxy → its recorded implementation). Upgrade
    functions (`upgradeToAndCall`) are explored only as guard checks: does a non-admin revert? Implementation swapping is not
    modelled, and abstains.
  - Without a recipe, APEX abstains with `deployment_recipe_missing` (a named class), never by guessing.
- **Capability.** Upgradeable contracts are explored in the state they actually run in.
- **Dependencies.** Slice S2 (USX human-assisted recipe) and S1 (recipe storage); AP-1; AP-3.
- **Test.**
  - Positive: a UUPS fixture and a transparent-proxy fixture explore the initialised proxy state.
  - Negative: (a) a recipe naming an implementation whose code hash differs from the compiled one is refused; (b) a fixture whose
    initializer can be called twice must yield a would-be claim; (c) its fixed twin, `initializer` correctly applied, must yield none.
- **Success.**
  - Fixtures: 3 of 3 correct.
  - USX (development): ≥ 10 of 15 contracts reach `explored`. Entry points completed rise from 0 of 9 to ≥ 50% of the (larger)
    entry-point denominator. The denominator change is reported.
- **Cost.** 150–250k tokens. Runtime: per-contract cost is unchanged; there are more contracts (see AP-6).
- **Risk.** The recipe is human-assisted on USX (slice S2), so USX results are supervised and never count (slice rule [C]).

### AP-5. Named storage regions: diamond and ERC-7201 (= A3) plus a recipe-declared facet table (P2)

- **Weakness.** E-A4, E-A15.
- **Change [P].**
  - Apply A3 as written [C]: only the canonical pattern is recognised (a constant `keccak256("…")` position; a function whose only
    statement binds `s.slot`). The struct is modelled as a named region of **scalar and mapping** fields.
  - Add a diamond facet table **from the recipe only** (selector → facet). A call to the diamond routes through it. A selector absent
    from the table reverts, as the diamond does. A `diamondCut` abstains.
- **Capability.** The facets of TreasuryDiamond are explored, and so is cross-facet state.
- **Dependencies.** AP-0; the recipe (S2); the facts of slice plan §11 item 3 (MISSING).
- **Test.** A3's test [C]:
  - Positive: the canonical pattern.
  - Negatives that must abstain: a computed or caller-supplied slot; two regions at the same position; a non-scalar field. Plus a
    selector-collision fixture: the recipe maps one selector to two facets, so the recipe is refused.
- **Success.**
  - USX facets: 0 of 9 → ≥ 7 of 9 entry points completed.
  - D2-style measurement: no facet writes outside its region on the fixture.
  - [A] whether `TreasuryStorage._getStorage()` is canonical is MISSING (full plan §11 item 2). If it is not, the success criterion
    is "abstains with a named class".
- **Cost.** 150–250k tokens.
- **Risk.** Pattern matching on assembly is the riskiest trust extension. It is mitigated by the A3 negatives and by forge
  differential checks on the fixture (as in AP-3).

### AP-6. Recipe-driven multi-contract world and cross-contract exploration (= A5) (P1)

- **Weakness.** E-A5, E-A6. USX's interesting code is cross-contract (USX ↔ StakedUSX ↔ TreasuryDiamond ↔ AssetManager [C,
  `usx-investigation-1` §7]).
- **Change [P].**
  - **World.** One `World` holds N contract contexts at recipe addresses.
    - A call to an address the recipe names is a call into that modelled contract.
    - A call to an ERC-20 the recipe declares as a **test double executed from source** (the protocol's own mock, or OZ `ERC20`
      through AP-1) is executed.
    - Any other external call still abstains (`external-call`).
  - **Moves.** Moves are (actor, contract, function, args) over every recipe contract.
  - **Search.** The deep strategy's layered search [C, `deep-explorer.ts`] runs over the joint state. Coverage-guided frontier
    selection uses a joint abstract key.
  - **Budget.** The budget is allocated per *world*, not per contract. The current 400k-transition total is kept as the
    preregistered default.
  - **Invariant candidates.** These now include *cross-contract* relations: the one-way and conservation families over pairs of
    contracts' scalars, `A.x == B.y`, and `A.balanceOf(B) ≥ B.liability`. They go through the unchanged quality rules.
- **Capability.** Cross-contract attack-path exploration: sequences that touch ≥ 2 contracts, with minimisation, under full-model
  fidelity.
- **Dependencies.** AP-1, AP-3, AP-4; the recipe (S1/S2); the invariant engine for replay (AP-9).
- **Test.** A5's test [C], extended. The fixtures are written before the code:
  - Positive (a): a two-contract vault/strategy fixture with a seeded cross-contract accounting bug that a 3-transaction sequence
    reveals.
  - Positive (b): a staking/rewards fixture with a reward over-payment that needs a call on the treasury and then a claim.
  - Negative (c): the safe twins of (a) and (b) give 0 would-be claims.
  - Negative (d): a call to an address outside the recipe abstains.
  - Negative (e): a fixture whose invariant holds only because of depth must be rejected (the depth-extension rule [C]).
- **Success.**
  - Fixtures: 2 of 2 seeds raised as fully modelled would-be claims, 0 on the twins, (d) and (e) correct.
  - Coverage on the fixtures, against exhaustive enumeration: ≥ 80% of the concrete states. The single-contract deep strategy
    reaches 88–100% [C, §10.4].
  - USX (development): would-be claims, if any, all replayed by AP-9.
- **Cost.** 300–500k tokens. Runtime: joint state spaces grow fast [A]. A preregistered budget of 300 s CPU in the existing bounded
  child [C, §11.3] may become binding; `frontier_dropped` is reported, never hidden.
- **Risk.**
  - State explosion: mitigated by the per-world budget and the coverage report.
  - Wrong test-double behaviour: doubles come only from the protocol's own code or pinned OZ (hash-keyed), never from hand-written
    mocks inside APEX.

### AP-7. Actor and permission model from evidence (= §10.2.3, implemented) (P2)

- **Weakness.** E-A8. CEOThrone and ReentranceExploit show that the fixed actors cannot express "who could do this".
- **Change [P].**
  - Actors come from three sources:
    1. the recipe's actor set and role grants;
    2. authority facts (`authority.ts` [C]);
    3. AP-3's role summaries.
  - Roles: each role holder is an actor. The `attacker` holds no role unless a modelled transition grants it one.
  - Add a fourth actor class `third_party` (an unprivileged honest user).
  - New FP rule **gift** [P, from E-A11]: an actor-value counterexample whose gain was paid *by another actor's own `msg.value` in the
    same transaction*, where that payer chose the recipient as an argument, is reclassified `caller_chosen_payment`. The rule needs
    both static and dynamic evidence, like the existing rules (`fp-rules.ts:17–20` [C]).
- **Capability.** Privilege-aware claims. Fewer false leads of the KOTH and ReentranceExploit kinds.
- **Dependencies.** AP-3, AP-6, the recipe.
- **Test.**
  - Positive: a fixture where a role is *obtainable* through an unguarded `grantRole` path must keep the claim.
  - Negative: `ReentranceExploit.deposit`'s shape (re-authored, not the crytic file) must be reclassified.
  - Negative: a single-owner sweep is reclassified `privileged_behaviour` [C, existing rule].
- **Success.** On a preregistered fixture set: 0 false would-be claims of the gift and owner-sweep kinds, and 100% of the
  obtainable-role claims kept.
- **Cost.** 120–200k tokens.
- **Risk.** Over-reclassification hides real privilege escalations. The positive control above guards against that.

### AP-8. Close two fidelity gaps: variable shadowing and the re-entering attacker (P2)

- **Weakness.** E-A10 (a silent wrong semantics that produced a false claim) and E-A9 (a missed reentrancy class).
- **Change [P].**
  - (a) **Shadowing.** At index time, a state variable declared in more than one contract of a linearisation is resolved per
    declaring scope. Where the interpreter cannot resolve which declaration an expression reads, it records a new approximation kind
    `shadowed-state`, and the counterexample is **suppressed** (gate rule §10.1 [C]).
  - (b) **Re-entry.** Enable the existing `callbacks` plan [C, `simulate.ts:153, 159`] for one actor, `attacker_contract`. Its
    receive hook may call any entry point of the world, to depth 1 (preregistered). This is a new search family; the gate is
    unchanged.
- **Capability.**
  - (a) KOTH-type false claims become suppressions.
  - (b) Reentrancy and read-only-reentrancy invariants become explorable.
- **Dependencies.** None for (a). AP-6 for (b) to matter cross-contract.
- **Test.**
  - (a) Positive: a KOTH-shape fixture (re-authored) must be suppressed with `shadowed-state`. Negative: a non-shadowed fixture with
    the same shape and a real bug keeps its claim.
  - (b) Positive: a classic reentrancy fixture violates "attacker net ≤ 0". Negatives: its `nonReentrant` twin and its
    checks-effects-interactions twin give 0 claims.
- **Success.** (a) 100% of the shadowing fixtures suppressed. (b) 1 of 1 positive, 0 of 2 twins.
- **Cost.** 100–180k tokens. Runtime: (b) roughly doubles the transitions per state [A].
- **Risk.** (b) enlarges the state space. It is budgeted separately and reported.

### AP-9. Would-be claims become replayable invariant candidates (= §10.2.5, through the invariant engine) (P1)

- **Weakness.** E-A12. APEX's would-be claims are measured by nobody, unless a stage-4 template happens to fit.
- **Change [P].**
  - Every *accepted* APEX candidate and every *would-be* counterexample is exported in the shadow record as:
    - (i) an invariant candidate in the invariant engine's registry (source `apex`; slice mapping row [C, slice plan §4.1]);
    - (ii) a seed sequence (actors, calls and arguments mapped to the compiler ABI).
  - The invariant engine replays it on the recipe-deployed bytecode with the slice's controls (C-INIT, C-HONEST, C-DET, C-ALLOW).
  - The outcome is written as an **evaluation of APEX's claim** by `foundry-invariant@0` (`supports` / `contradicts` /
    `not_reproduced`). A disagreement becomes a *fidelity record*: an APEX semantics defect to fix, kept forever.
  - APEX output is still not stored as a hypothesis until the owner ends shadow mode. The replay result *is* stored as a measurement
    linked to the shadow record.
- **Capability.** An APEX fidelity rate measured on real bytecode. This is the evidence that would justify leaving shadow mode.
- **Dependencies.** Slice S3 (invariant engine v0) and its registry; AP-6 for multi-contract sequences.
- **Test.**
  - Positive: `Overflow.add`-shape (re-authored) and the AP-6 fixtures' claims must replay `supports`.
  - Negative: a deliberately mis-modelled fixture (a summary disabled to force a wrong path in a test-only build) must replay
    `contradicts` and create a fidelity record.
- **Success.**
  - Replay agreement on the preregistered fixtures: ≥ 90%. Every disagreement is explained.
  - On the AW-v1 sealed set: replay agreement ≥ 80% of would-be claims (the shadow-exit criterion, §7.4).
- **Cost.** 120–200k tokens (the invariant engine itself is the slice's).
- **Risk.** Seeds may not map one-to-one onto the ABI (internal moves, abstract actors). Unmapped seeds are recorded as
  `not_replayable`, never as agreement.

### AP-10. Whole-protocol map and abstention-driven work queue (P2)

- **Weakness.** E-A3 and E-A7. There is no per-protocol view of what was understood.
- **Change [P].**
  - A per-run **protocol map** in the shadow record. Per contract and region: deployed (yes/no and how), entry points (own and
    inherited), explored, abstained (by AP-0 class and location), and coverage.
  - The map is shown in the dossier panel labelled "APEX shadow: unvalidated" [C, §11.3 dashboard].
  - The top abstention classes by blocked statements become the ordered queue for the next APEX increment. This makes it a
    measurement, as §11.3 intended.
- **Capability.** "Whole-protocol understanding" as a measured, auditable artefact, not a claim.
- **Dependencies.** AP-0, AP-1, AP-6.
- **Test.**
  - Positive: on the dev fixtures, the map equals the hand-written ground truth.
  - Negative: a contract removed from the recipe shows as `not_deployed`, not as `explored`.
- **Success.** Fixture maps 100% equal to the truth. The blocked-statement totals equal AP-0's per-class counts.
- **Cost.** 80–140k tokens.
- **Risk.** Readers may over-trust the map. Every number carries the shadow label.

---

## 4. Weirdness improvements (v1; every item enters ONE new preregistration, WEIRDNESS v1)

v0 is frozen as it is (`RULES_SHA256 c26889a1…` [C]). v1 is a new identity `weirdness-rules@1` with its own hash, and v0 stays
runnable for comparison and for the slice's arms.

### WD-0. Scope and code-role filter (P1)

- **Weakness.** E-W5 (4 of 5 USX questions on `test_*` functions).
- **Change [P].**
  - Use the run's official in-scope paths when present.
  - Otherwise classify the code role of each file: `test` (Foundry `*.t.sol`, `test/`, contracts inheriting `Test`), `script`,
    `mock` (`mocks/`, `Mock*`), `production`.
  - Questions are raised only on `production` functions in scope. Comparison sets may include the other roles, labelled.
  - Out-of-scope questions are counted in `considered`, not emitted.
- **Capability.** No test or mock noise. Questions land where a programme pays.
- **Dependencies.** The run's scope record [C, USX run]. None otherwise.
- **Test.**
  - Positive: a fixture with the same anomaly in `src/` and in `test/` raises exactly 1 question (`src/`).
  - Negative: the 5 USX question shapes (re-authored as fixtures) raise 0.
- **Success.** 0 questions on test, script or mock files in every v1 set. On USX (development): 0 out-of-scope questions.
- **Cost.** 30–60k tokens.
- **Risk.** An in-scope mock (USX has `src/mocks/MockAssetManager.sol` in scope [C]) is excluded by role. Decision: scope wins over
  role (it stays in), and this is recorded.

### WD-1. Inheritance- and dependency-aware guard facts (P1)

- **Weakness.** E-W6 (W1 on an `initializer`-guarded function; only own declarations are compared).
- **Change [P].**
  - Compare entry points *as deployed*: inherited functions are included in the component's comparison set.
  - A guard is a fact from three sources: (i) modifiers and `msg.sender` checks as today; (ii) AP-3's hash-keyed OZ summaries
    (`initializer`, `onlyRole(R)`, `onlyOwner`, `whenNotPaused`, `nonReentrant`); (iii) dependency-source modifiers resolved through
    AP-1's closure.
  - `onlyRole(R)` is *parametric*. Two functions guarded by different roles are not "missing" each other's guard.
  - `initializer`/`reinitializer` functions are compared only with other initializers, never with setters.
- **Capability.** W1 becomes meaningful on modern OZ-based code, which v0 could not read.
- **Dependencies.** AP-1's closure (the same code path); AP-3's summaries (shared, read-only).
- **Test.**
  - Positive: an OZ fixture where one of four `onlyRole(ADMIN)` setters lacks it raises W1 (high).
  - Negatives: (a) the `PrivateGatewayScroll.initialize` shape raises 0; (b) setters guarded by *different* roles raise 0; (c) an
    inherited `onlyOwner` through `Ownable2Step` raises 0.
- **Success.** All fixtures pass. On the AW-v1 held-out set: W1 noise ≤ 0.5.
- **Cost.** 80–140k tokens.
- **Risk.** It inherits AP-3's summary risk. The summaries are shared, not re-implemented.

### WD-2. Replace W2 with W2r: a role-grounded accounting gap (P1)

- **Weakness.** E-W2 (W2 is the largest noise source: 43 questions, 0 unique on target; quadratic cost).
- **Change [P].**
  - **Retire W2 from emission.** Its pairs are still counted under `considered` for comparison with v0.
  - **W2r** fires only when *both* of these hold:
    1. the pair (a, b) is an `aggregate`/`ledger` pair, or a `ledger`/`ledger` pair over the same key, according to `state-roles.ts`
       [C]; that is, a relation the code itself implies, not mere co-occurrence;
    2. F changes one side by an amount *derived from* a value that the co-writers use for both sides, in the same statement or
       through one local, while F changes the other side not at all.
  - Admin configuration setters (caller-guarded, writing only scalars without a ledger role) are excluded.
  - Each W2r question carries a **test candidate**: the relation `rel(a, b)` as an invariant, in the slice's derived-invariant form
    (`aggregate == Σ ledger`) [C, slice plan §3.1(b)].
  - Per-run cap: 25 W2r questions, ranked by the number of co-writers.
- **Capability.** An accounting inconsistency detector whose output Foundry can test directly.
- **Dependencies.** `state-roles.ts` [C]; the invariant engine (slice S3) to test the candidate.
- **Test.**
  - Positive: (a) a `Wallet.refund`-like shape where the balance ledger is not reduced (re-authored); (b) a `totalSupply` not
    updated on one mint path.
  - Negatives: (c) a fee setter writing `fee` without `totalFees`; (d) two ledgers updated through a helper call (must be followed,
    or the rule must abstain, never fire); (e) the 37 unique W2 shapes of H2 are NOT used as fixtures, because H2 is spent and reserved.
- **Success.**
  - On AW-v1: W2r precision (on target / emitted) ≥ 0.4, against v0 W2's 2 of 43 = 0.05 on H2.
  - At least 1 W2r invariant candidate violated on EVM on a seeded instance.
  - Emitted questions ≤ 25 per instance.
- **Cost.** 120–200k tokens.
- **Risk.** Recall loss: W2 had 2 on-target questions, and W2r may lose them. Reported as a v0→v1 comparison on the development
  sets only.

### WD-3. Narrow W5a to W5r: a payout that can be repeated or redirected (P1)

- **Weakness.** E-W3 (owner sweeps and honeypots dominate). The useful case is `Wallet.refund`: a payout to the *caller* of an
  amount read from the caller's own ledger, with no reduction of that ledger.
- **Change [P].** W5r fires only when all four hold:
  1. the function is reachable by an unprivileged caller (no caller guard after WD-1);
  2. the payee is `msg.sender` or a caller-supplied address;
  3. the amount reads a ledger entry or a balance-like scalar;
  4. no write in the function reduces that entry or records the claim.
- A caller-guarded single-holder sweep becomes **context** (`owner_sweep`, not a question). It is recorded, counted, and not scored.
- Test candidate: template G2 ("no unprivileged actor ends with more value than deposited plus entitlement") targeted on F [C, slice
  plan §3.1].
- **Capability.** Keeps the one class where v0 was uniquely right. Removes the noise class.
- **Dependencies.** WD-1 (guard facts), `authority.ts` [C].
- **Test.**
  - Positive: a refund-without-subtraction fixture (re-authored).
  - Negatives: an owner sweep; a payout with a `claimed[msg.sender] = true` mark; a payout through a pull-payment helper that
    reduces the ledger (must be followed, or must abstain).
- **Success.** On AW-v1: W5r noise ≤ 0.4, and ≥ 1 unique on-target question, or a localised seed.
- **Cost.** 60–100k tokens.
- **Risk.** Helper-call following is a parser limitation. The rule must abstain rather than fire when a helper writes.

### WD-4. Keep W4, frozen, as a declared corroborator (P1)

- **Weakness.** E-W4 (precise, never unique).
- **Change [P].**
  - The W4 rule text and thresholds are unchanged.
  - Its role is declared `corroborator`: its questions are excluded from the *uniqueness* score by preregistration, counted in
    precision, and routed to T-UC-SEND [C] for an EVM check.
  - Extension, behind its own flag and scored separately: follow results checked through one helper (E-W8's limit "W4 sees only
    direct call sites" [C, README limitations]).
- **Success.** W4 precision on AW-v1 ≥ 0.8 (v0: 5 of 6).
- **Cost.** 20–40k tokens.
- **Risk.** None new.

### WD-5. W6: unusual contract relationships (new family) (P2)

- **Weakness.** E-W7 (no cross-contract rule). USX's risk is cross-contract [C].
- **Change [P].** Four preregistered rules. The relationships come from the shared model's external-call edges *and* the recipe's
  wiring (the recipe is a fact source, not the parser):
  - **W6a interface divergence.** The same selector is implemented by ≥ 2 contracts of the protocol (or one implementation against
    its interface's NatSpec), and the guard or write sets differ. Question: why is `X.f` guarded and `Y.f` not?
  - **W6b mint/burn asymmetry.** Contract A can increase a supply-like scalar of B (through B's mint) under a condition C1, while the
    matching decrease is reachable under a weaker or absent condition, or the reverse.
  - **W6c one-sided trust.** A calls B and trusts B's return value (no bound or check) while B is settable by a role A does not
    constrain (a configurable dependency).
  - **W6d orphan privilege.** A role is granted in deployment (recipe) to an address that no contract or actor of the recipe
    controls, or a privileged setter has no granted holder (a dead or unbounded privilege).
- Each rule carries a test candidate: W6a → R3 on the unguarded side; W6b → G1/X2; W6c → X1 on the trusted value; W6d → R1/R3.
- **Capability.** Anomalies *between* contracts, which no current engine asks about.
- **Dependencies.** Recipe (S1/S2); WD-1; AP-1 (to see implementations in dependencies).
- **Test.**
  - Positive: one fixture per rule with a seeded asymmetry.
  - Negatives: their twins, and a legitimate asymmetry (a bridge where mint is gated by a message and burn by the holder) that must
    stay silent or be classified context by a preregistered rule.
- **Success.** Fixtures 4 of 4 positive, 0 twins. On AW-v1: noise ≤ 0.6 and ≥ 1 cross-contract seed localised by W6 that no other
  solo arm localised.
- **Cost.** 200–350k tokens.
- **Risk.** Legitimate asymmetries are common in bridges and vaults. The test candidate requirement (WD-7) contains the noise: a
  question without an executable candidate is context, not a hypothesis.

### WD-6. W7: contradiction detection (new family) (P2)

- **Weakness.** v0 compares code with code only. It never compares code with its own stated intent, which is a classic source of
  real bugs.
- **Change [P].** Contradictions between two parsed facts of the same code:
  - **W7a name/effect.** `pause()` that does not write a pause flag; `onlyX` that does not read X's holder; `view`-like names
    (`get*`, `preview*`) whose implementation writes state.
  - **W7b NatSpec/effect.** `@notice` or `@dev` clauses from a small preregistered phrase list ("cannot exceed", "only callable by",
    "reverts if", "rounds down/up") with no matching guard, check or rounding call.
  - **W7c preview/execute.** In an ERC4626-shaped contract, `previewX` and `X` use different rounding helpers or formulae.
  - **W7d event/state.** An event named for a state change (`Withdrawn`, `RoleGranted`) is emitted on a path that does not change the
    named state.
- **Capability.** "Why does the code contradict itself?" These questions are naturally testable (W7c → V2; W7a → R3 or the named
  property).
- **Dependencies.** The parser must keep NatSpec comments. [A] The lexer currently may drop comments: MISSING, to be checked first; if
  so, W7b is deferred.
- **Test.**
  - Positives per sub-rule.
  - Negatives: a `pause` that delegates to OZ `_pause` (WD-1 must see it); a `preview` that legitimately rounds the other way as
    documented by EIP-4626 (preregistered direction table).
- **Success.** On AW-v1: noise ≤ 0.6 and ≥ 1 unique on-target question or a localised seed.
- **Cost.** 150–250k tokens.
- **Risk.** NatSpec is free text. Only the preregistered phrase list is used; no language model is involved.

### WD-7. Questions carry test candidates; a question without one is context (P1)

- **Weakness.** E-W8 (most questions are untestable, so they stay open forever).
- **Change [P].** Each v1 question carries `test_candidate`:
  - an invariant key from the slice's template vocabulary, or a derived relation;
  - the target contracts and functions;
  - the preregistered oracle;
  - the expected sign (what violation would mean).
  - A question whose rule cannot produce one is emitted as **context** (`epistemic: "context"`): stored, shown in the dossier, not
    counted as a hypothesis or as noise, and never sent to the invariant engine.
- **Capability.** Every hypothesis Weirdness emits can be killed or confirmed on EVM.
- **Dependencies.** The invariant engine's registry (slice S3); a *post-slice* extension of the mapping table for W2r, W5r, W6 and W7
  (the slice's table is frozen at F for W1–W3 [C]).
- **Test.**
  - Positive: every emitted v1 hypothesis has a candidate that the registry accepts (schema-valid).
  - Negative: a rule with no candidate mapping emits only context.
- **Success.** 100% of v1 hypotheses carry a registrable candidate. On AW-v1: ≥ 60% are actually *executed* (deployed and campaigned).
- **Cost.** 60–100k tokens (on top of the registry).
- **Risk.** "Context" could become a bin for hiding noise. Context counts are reported beside the hypotheses, every time.

### WD-8. APEX traces as context, ranking only (P2)

- **Change [P].** See §5.2. Weirdness reads APEX's shadow record (coverage, honest-run facts) to **rank** questions and **annotate**
  them. It never suppresses on APEX's word.
- **Test.**
  - Positive: on a fixture where APEX completed F's honest run and moved the questioned variable, the question gains the annotation.
  - Negative: with APEX output removed, the *set* of questions is identical; only the order changes.
- **Success.** The set is invariant under APEX on/off (exactly). Rank effect: on AW-v1, the mean rank of on-target questions improves
  (preregistered one-sided test, reported even if null).
- **Cost.** 40–80k tokens.

### WD-9. Weirdness in the real pipeline, with budget and the substrate label (P1, plumbing)

- **Weakness.** E-W9 and E-W10, and the five integration gaps listed in the v0 README [C].
- **Change [P].**
  - Implement that README's list:
    - steps in `createRepositoryResearchRunIn` before `build_dossier`;
    - dispatch in both worker modes;
    - the identity row as a real migration (owner gate G3 of the full plan);
    - the chunked-model read;
    - a per-run cap.
  - Record `substrate: agentsmith-solidity-parser` in every evaluation relation that the scorecard reads, so a parser validator's
    `supports` is never shown as independent.
- **Dependencies.** Slice S1 (chunked storage); the owner's migration approval.
- **Test.**
  - Positive: the dossier groups questions into investigations.
  - Negative: a parser-validator `supports` is labelled `same_substrate`.
- **Success.** 0 `cross_family` labels between parser identities in any report.
- **Cost.** 150–250k tokens.

### Generalisation to unfamiliar protocols (applies to WD-0…WD-7)

- v0's rules were tuned on crytic by one author [C].
- v1 is measured only on material none of its authors has seen: the AW-v1 sealed sets and the real-code held-out set R-AW (§7).
- Generalisation is claimed only for the protocol types present in those sets, with per-type numbers.
- No rule may be edited after the v1 preregistration commit; any edit is a v1.1 with a new held-out set.

---

## 5. Combined architecture

### 5.1 Roles and substrates

| engine | role | reads code via | executes on | may support or weaken others |
|---|---|---|---|---|
| APEX (shadow) | explorer and invariant proposer | parser | bounded interpreter | **no** (measurement only) |
| Weirdness v1 (experimental) | anomaly questioner | parser (+ recipe facts) | none | **no** (no evaluator role) |
| Structural | pattern specialist | parser | none | no |
| Slither | static detectors | Slither IR (solc) | none | yes, against parser engines (`shares_compiler` with forge, disclosed) |
| Parser validators | challengers | parser | bounded interpreter | corroboration only for parser engines |
| Invariant engine v0 (slice) | executor and evaluator | solc ABI + recipe | revm (forge) | **yes**: the only cross-substrate evaluator of APEX and Weirdness |
| Stage-4 templates | executor and evaluator | solc ABI | revm (forge) | yes, but shares forge with the invariant engine: corroboration between those two |

### 5.2 The exchange protocol (one round each way, as in the slice; PROPOSED)

```
            ┌────────────── shared model (parser) ───────────────┐
            │                                                     │
   Weirdness v1 ──(Q: question + test_candidate)──► APEX shadow ──(C: candidate/seed)──► invariant engine (EVM)
        ▲                                             │                                     │
        └──────(T: APEX trace context, rank only)─────┘                                     │
        ▲                                                                                   │
        └─────────────────(E: EVM outcome on Q's candidate: supports/contradicts)───────────┘
```

**Q → APEX (Weirdness questions as exploration targets).** For each v1 question, APEX receives (contract, function, variables,
test_candidate). It may:
1. add the question's relation as an **extra invariant candidate** (source `weirdness`), which goes through APEX's quality rules
   unchanged;
2. **weight** the frontier toward states where the questioned function is enabled and the variables are non-default (a preregistered
   priority bonus, within the same budget).

APEX's result on the question is one of:
- `explored_holds(depth, coverage)`;
- `would_be_violation(sequence)`;
- `not_reached`;
- `abstained(class@loc)`.

It is written to the shadow record, keyed by the question's lead key. **This result never changes the question's status.** A
`would_be_violation` becomes a seed sequence for the invariant engine (AP-9).

**APEX → Weirdness (traces as context).** Weirdness reads, per function:
- completed or not (honest run);
- guard sides exercised;
- variables moved;
- the would-be claims touching it.

It uses them only to **order** questions and to attach annotations such as "APEX: function never completed: question may be
unreachable" or "APEX: honest runs moved `a` without `b` and the candidate `rel(a,b)` was rejected by the refinement rule". A rejected
APEX candidate does **not** suppress the W2r question, because the two read the same parser (principle 3).

**→ invariant engine (both).** Both engines' candidates enter the one registry, preregistered before the campaign [C, slice plan
§3.1(c)]:
- APEX candidates (source `apex`) and Weirdness test candidates (source `hypothesis`, generator `weirdness-rules@1`);
- C-QUAL applies per *generator*: an unqualified generator's violations stay tier 1 [C, slice plan §3.1];
- targeted-campaign priority order as in the slice (APEX, Slither, Weirdness, structural) [C, slice plan §3.3], with the per-instance
  cap.

**EVM outcomes back to both.**
- A violation becomes a hypothesis `foundry-invariant@0`. The slice's linker writes `localises`/`explains` to the Weirdness question
  and `replays` to the APEX record [C, slice plan §4.2].
- A `held(runs, depth)` on a Weirdness candidate is at most `weakens` for that question [C, full plan §4.4].
- A replay disagreement with APEX is a `contradicts` and an APEX fidelity record (AP-9).

**Agreement accounting.** When APEX and Weirdness point at the same function, the record says `same_substrate_corroboration
(parser)`. When Slither also points there, `slither-ir` agreement is recorded as cross-substrate *pointing* (tier 1). Only an EVM
outcome moves a hypothesis.

### 5.3 How Foundry reproduces their results

1. **Invariant engine (primary, slice S3).** Recipe deployment, ABI handlers, ghost ledgers, the controls listed in §5.2,
   shrinking, and `Repro_*.t.sol` emission [C, slice plan §3.4]. For APEX and Weirdness this plan adds only:
   - (a) the mapping rows for W2r, W5r, W6 and W7 → template keys (§4), as a **post-slice amendment** (the slice's table is frozen at
     F [C]);
   - (b) APEX seed sequences as the campaign's first sequences (already a slice row [C]);
   - (c) the replay-evaluation record of AP-9.
2. **Stage-4 templates (secondary).** Extend `template-author.ts` with a `recipe` input:
   - constructors with parameters and proxy initialisation come from the validated recipe, removing the `unsupported_by_model`
     refusal of E-S1;
   - new templates T-INIT-TWICE (R2 shape), T-ROLE-GAP (W1/W6a shape) and T-LEDGER-REPEAT (W5r shape), each with its oracle and
     its controls preregistered in `registry.ts` style [C].
   - Cost: 150–250k tokens. Shared risk: templates and the invariant engine both run on forge, so they corroborate each other but are
     not independent of each other.
3. **Echidna (O1, optional, needs D5).** Replays EVM violations on hevm. This is the only way to get substrate diversity *between*
   executors [C, full plan §4.1].

### 5.4 How verified lessons are retained (the planned memory only)

| what | where (planned) | used by |
|---|---|---|
| validated recipe and compile profile per (repository, commit, manifest) | slice S1 exact-key recall [C] | APEX AP-4/AP-6, templates, invariant engine |
| APEX fidelity records (replay disagreements) | full plan 0031 lessons (`failed_hypothesis`, attributed to an APEX semantics defect) [C, full plan §3.6] | the APEX work queue (AP-10); never used to suppress at runtime |
| human triage verdict per Weirdness lead key | full plan 0029 [C, M4] | Weirdness ranking: a key triaged `not_a_bug` on the same commit is shown as such (never deleted) |
| per-rule precision per protocol type | full plan 0032 engine performance [C, M9] | the **next** preregistered version's thresholds, never online tuning |
| OZ summaries (AP-3) | hash-keyed files in the repository, checked in forge | APEX and Weirdness (shared, read-only) |

No new tables are proposed here. Anything beyond the slice's exact-key recall waits for the owner's approval of M2/M4/M8/M9. If those
are not approved, retention is limited to the slice's recall, and the lessons stay in run records and READMEs, as today.

---

## 6. Interaction with each engine's status

- **APEX** remains shadow throughout §3. The exit criteria are in §7.4 and need a separate owner decision.
- **Weirdness v1** is experimental until the AW-v1 gate (§7.4) passes. v0 remains the version in the slice's arms.
- **The knowledge library** is not used by any arm of AW-v1. If it is later approved, a library ON/OFF experiment needs its own sealed
  sets [C, slice plan §14].

---

## 7. Proving unique contribution

### 7.1 Arms (one evaluator, frozen commit F′ of this experiment, every instance in isolation)

| arm | engines |
|---|---|
| `B′` | the slice's frozen arm C at F (the post-slice state of the art). If the slice stopped, the slice's arm B at `88031fc` |
| `S_apex` | APEX v1 alone + invariant-engine replay of its candidates and seeds (AP-9) |
| `S_weird` | Weirdness v1 alone + invariant-engine campaigns on its test candidates |
| `S_slither`, `S_struct` | as in the slice (reference solo arms) |
| `X′` | invariant engine with templates and shared-model invariants only (no hypothesis-derived candidates) |
| `C′` | everything, with the §5.2 exchange on |
| `C′−apex`, `C′−weird` | ablations: C′ with one engine removed |
| `C′−exchange` | C′ with APEX and Weirdness both present but Q→APEX and APEX→Weirdness off |
| `P′` | placebo: X′ + as many extra targeted campaigns as C′ ran, aimed at deterministic random functions |

### 7.2 Sets (strict matching as the slice defines it; seed is the unit)

| set | definition | proves |
|---|---|---|
| `T_e`, `L_e` | strict tier-2 matches and localised tier-1 seeds of solo arm e | solo capability |
| `U_e = T_e \ ⋃_{f≠e} T_f \ T_X′ \ T_P′` | seeds only e's solo arm matches | unique discovery (strict) |
| `Abl_e = T_C′ \ T_{C′−e}` | seeds lost when e is removed | marginal contribution inside the combination |
| `Δ′ = T_C′ \ (T_X′ ∪ T_P′ ∪ ⋃_e T_e)`, with `Δ′_confirm` and `Δ′_localise` | as the slice [C, slice plan §5] | combination effect |
| `Δ_x = T_C′ \ T_{C′−exchange}` | seeds that need the APEX↔Weirdness exchange itself | value of the exchange |
| `Lost′ = (⋃_e T_e ∪ T_X′) \ T_C′` | interference | must be reported |
| substrate split | for each match, whether the chain contains an EVM evaluation (required for tier 2) and which parser engines merely pointed | independence |

**Claim rules (PROPOSED, preregistered).**
- "Engine e contributes uniquely" requires **both**:
  - `|U_e ∪ Abl_e| ≥ 2` pooled over the two sealed sets;
  - each such seed's chain is attributable to e (a `targeted_by`/`replays`/`localises` link from e's record).
- "The exchange contributes" requires `|Δ_x| ≥ 1` and `Δ_x ⊄ T_P′`.
- A seed matched only through parser-substrate agreement is never counted.

### 7.3 Held-out sources and the selection rule

The following are excluded, because they are used or reserved:
- smartbugs-curated (spent H2; reserved);
- crytic (development);
- SolidiFI, the time-split Code4rena/Sherlock slice, `eval/heldout*`, benchmark-b and heldout5 (reserved or sealed
  [C, library design §17.1]);
- the slice's S1, S2, D and EX01 (never reused [C, slice prereg §8]);
- USX, and the full plan's untouched target U (once selected).

| set | what | how |
|---|---|---|
| **AW1, AW2 (sealed, new)** | ≥ 3 protocols each, 5–10 contracts. The categories are chosen to stress *this* plan: an upgradeable proxy + OZ AccessControl protocol, a diamond treasury with namespaced storage, a vault + strategy + rewards protocol, and an OFT/mint-burn pair. ≥ 12 seeds per set, ≥ 6 cross-contract, ≥ 3 seeds of each of the kinds W2r, W5r, W6 and W7 aim at (author-blind to the rule texts). A safe twin per protocol; decoys (legitimate asymmetries, owner sweeps, by-design payments, shadowed but harmless variables) | authored in the slice's isolated environment with the slice's author kit and validator [C, slice plan §13], by new author sessions that never saw this plan's rule texts, sealed with commitments only. **The slice's machinery is reused; its sets are not** |
| **R-AW (real code, untouched)** | 3 real protocols | **Selection rule [P]:** among `bounty_programs` with `verification = official_confirmed`, a public GitHub repository with `foundry.toml`, Solidity ≥ 0.8.20, ≥ 5 in-scope deployable contracts, at least one of (proxy/initializer, diamond, ≥ 3 contracts with cross-contract calls) detectable from the file list only, and no mention anywhere in this repository (scripted check, output committed). Exclude USX/Scroll, the full plan's U, anything in `eval/reserved-sources.json` or the planned library's ingest list. Order by `sha256(programme key ‖ AW-v1 prereg commit)`; take the first 3. Content is not opened before the gate. Passive, local, no RPC |
| **N-AW (real safe)** | 2 audited protocols at a post-audit commit with no known valid finding, chosen by the same rule with the condition "audit report public and all findings fixed" | measures noise on production-quality code |

**What each set can show.**
- AW1/AW2 give strict recall, unique contribution and false positives, with ground truth.
- R-AW and N-AW give coverage, noise (blind human triage against a preregistered rubric) and any tier-2 candidate (owner-only
  handling). They give **no recall claim**.

### 7.4 Gates (numbers preregistered at AW-v1's G0; proposed values)

**APEX v1 (shadow) passes** when all of these hold:
1. on AW1, contracts explored ≥ 70% and entry points completed ≥ 50% (the USX supervised baseline is 2 of 15 and 0 of 9: for
   reference only);
2. 0 would-be claims on twins and decoys after AP-7/AP-8;
3. replay agreement (AP-9) ≥ 80% of would-be claims, with every disagreement recorded as `contradicts`;
4. `|U_apex ∪ Abl_apex| ≥ 1` on AW1.

The same must then hold on AW2, used once. **Leaving shadow mode** needs criteria 1–4 on both sets **and** a separate owner decision.

**Weirdness v1 passes** when all of these hold:
1. on AW1 and R-AW pooled, noise ≤ 0.6 (v0: 0.80);
2. ≥ 3 unique on-target questions, or ≥ 3 seeds in `L_weird` that no other solo arm localised;
3. ≤ 2 questions on twins, decoys and N-AW together;
4. ≥ 60% of hypotheses executed (WD-7);
5. `|U_weird ∪ Abl_weird| ≥ 1`.

The same must then hold on AW2, used once. Otherwise the verdict is "mostly noise" or "inconclusive", by the v0 definitions adapted.

**Stop rule.** Any tier-2 candidate on a twin, in any arm, stops the experiment for a root-cause report (as the slice does [C]).

---

## 8. Sequencing relative to the USX vertical slice

**Facts.**
- [C] The slice's baseline arm is frozen at `88031fc`.
- [C] Its solo arms E_apex and E_weirdness run "engine e alone" at the development commit F. F includes whatever engine code exists
  at the freeze (G5).
- [C] APEX A1–A5 are explicitly out of the slice (prereg §8; slice plan §4).
- [C] The mapping table is frozen with F.
- [C] F stays unchanged through S7.

**Rule [P].** No code from this plan may be on the slice's development line before G7 (the slice verdict). Otherwise:
- E_apex and E_weirdness would silently measure different engines than preregistered;
- arm C would gain unregistered capabilities;
- the slice's Δ would mix two experiments.

**Recommended order.**

| phase | when | what | merges into the slice line? |
|---|---|---|---|
| 0 | now | this design; owner review | doc only (this commit) |
| 1 | after G7 (recommended) **or**, if the owner approves, in parallel on an isolated branch `apex-weirdness-v1` cut from `88031fc` + docs | AW-v1 preregistration (G-AW0): rule texts of WD-0…WD-7, APEX fixtures and success numbers, the held-out selection rule's *output* (names only, content unopened), the AW1/AW2 author arrangement | **never before G7** |
| 2 | after G-AW0, and after the slice's S1–S3 artefacts exist (chunked storage, recipe, invariant engine) | P1 items: AP-0, AP-1, AP-2, AP-3, AP-4, AP-6, AP-9; WD-0, WD-1, WD-2, WD-3, WD-4, WD-7, WD-9 | after G7 only |
| 3 | after phase 2's fixture gates | P2 items: AP-5, AP-7, AP-8, AP-10; WD-5, WD-6, WD-8; template extensions (§5.3) | after G7 only |
| 4 | freeze F′ | AW1 evaluation (all arms, §7.1); gate | — |
| 5 | if AW1 passes | AW2, used once; verdicts | — |

**Parallel-branch caveats** (if the owner wants phase 1–2 before G7):
- The branch must not import the slice's sealed material (it has none: sets are outside the repository [C]).
- Development sessions on it must not be the slice's author or evaluator sessions.
- Its fixtures must not be derived from USX's supervised run output after G5. USX is supervised and never counts anyway [C].
- **If the slice stops**, B′ falls back to the slice's arm B at `88031fc`, and phase 2's dependencies on S1–S3 must be built here,
  which adds about 1.0–1.9M tokens (the slice's S1–S3 estimates [C, slice plan §6]).

---

## 9. Prioritised plan

### 9.1 Table

Priority: **P1** = needed for any whole-protocol result; **P2** = quality and breadth after P1.

| id | improvement | prio | depends on | tokens | test (preregistered; + / − controls) | gate |
|---|---|---|---|---|---|---|
| AP-0 | abstention taxonomy + gate observations | P1 | — | 40–70k | 13 USX `why` strings → named classes / a truly undefined callee stays `other` | fixture gate; `other` ≤ 1/13 on re-classification |
| AP-1 | dependency sources (A1) | P1 | C3 manifest, S1 compile profile, AP-0 | 120–200k | OZ-inheriting fixture moves / digest mismatch refused | `unresolved call` 7→0; `no_entry_points` 6→≤1 (USX, dev) |
| AP-2 | model by hash (A2) | P1 | S1 chunked storage | 30–60k | >1 MiB model hash equal / tampered chunk refused | `read=by_hash` |
| AP-3 | OZ summaries, forge-differential (A4+) | P1 | AP-1, forge | 180–300k | summary = forge on ≥20 sequences / modified OZ file → no summary | 100% differential agreement |
| AP-4 | proxy-context deployment | P1 | S1/S2 recipe, AP-1, AP-3 | 150–250k | UUPS/transparent fixtures / code-hash mismatch, double-init twin | 3/3 fixtures; USX ≥10/15 explored (dev) |
| AP-6 | multi-contract world (A5) | P1 | AP-1/3/4, recipe | 300–500k | 2 cross-contract seeds / twins, unknown address, depth artefact | 2/2, 0 twins, ≥80% coverage vs exhaustive |
| AP-9 | replay via invariant engine | P1 | S3 engine, AP-6 | 120–200k | Overflow-shape and AP-6 claims replay / forced mis-model → `contradicts` | ≥90% fixtures; ≥80% on AW1 |
| AP-5 | diamond / ERC-7201 regions + facet table (A3) | P2 | AP-0, recipe | 150–250k | canonical pattern / computed slot, collision, non-scalar | USX facets ≥7/9 or named abstention |
| AP-7 | evidence-derived actors + gift rule | P2 | AP-3, AP-6 | 120–200k | obtainable role kept / gift and sweep reclassified | 0 false gift/sweep; 100% obtainable kept |
| AP-8 | shadowing approximation + re-entering attacker | P2 | — / AP-6 | 100–180k | KOTH-shape suppressed, reentrancy found / non-shadow bug kept, guarded twins clean | 100% / 1 of 1, 0 of 2 |
| AP-10 | protocol map + work queue | P2 | AP-0/1/6 | 80–140k | map = ground truth / removed contract → `not_deployed` | 100% |
| WD-0 | scope and code-role filter | P1 | scope record | 30–60k | `src/` raised, `test/` not / USX shapes → 0 | 0 test/script/mock questions |
| WD-1 | inheritance-aware, role-parametric guards | P1 | AP-1, AP-3 | 80–140k | missing `onlyRole` raised / initializer, different roles, `Ownable2Step` silent | W1 noise ≤0.5 (AW) |
| WD-2 | W2 → W2r (role-grounded) | P1 | state-roles, S3 | 120–200k | refund-nosub, missing totalSupply / fee setter, helper ledgers | precision ≥0.4; ≤25/instance |
| WD-3 | W5a → W5r | P1 | WD-1 | 60–100k | refund without subtraction / owner sweep, claimed mark, pull helper | noise ≤0.4; ≥1 unique |
| WD-4 | keep W4 frozen, corroborator | P1 | — | 20–40k | v0 W4 fixtures unchanged | precision ≥0.8 |
| WD-7 | test candidate or context | P1 | S3 registry; post-slice mapping | 60–100k | every hypothesis registrable / no-mapping rule → context | 100% registrable; ≥60% executed |
| WD-9 | pipeline, migration, substrate label | P1 | S1, owner migration gate | 150–250k | dossier groups / parser `supports` = `same_substrate` | 0 parser `cross_family` |
| WD-5 | W6 cross-contract relationships | P2 | recipe, WD-1, AP-1 | 200–350k | 4 seeded asymmetries / twins, legitimate bridge asymmetry | ≥1 unique cross-contract localisation |
| WD-6 | W7 contradictions | P2 | NatSpec in lexer [A] | 150–250k | name/NatSpec/preview/event positives / OZ `_pause`, EIP-4626 rounding | noise ≤0.6; ≥1 unique |
| WD-8 | APEX traces as rank-only context | P2 | AP-10 | 40–80k | annotation present / question set identical with APEX off | set invariance exact |
| X-1 | template extensions with recipe input (§5.3) | P2 | S1/S2 recipe | 150–250k | T-INIT-TWICE, T-ROLE-GAP, T-LEDGER-REPEAT on fixtures / twins | C-NOOP/C-HONEST pass; 0 twin fires |
| X-2 | exchange protocol (§5.2) + post-slice mapping rows | P1 | AP-9, WD-7 | 120–200k | Q→APEX adds candidate and weighting / APEX-off leaves question set unchanged | records complete on dev fixture |
| EV-1 | AW-v1 preregistration, selection script, author arrangement | P1 | owner G-AW0 | 150–250k | selection script deterministic / reserved source excluded | committed before any phase-2 code |
| EV-2 | AW1 evaluation (all arms) | P1 | F′ | 200–350k | §7.1–7.4 | APEX and Weirdness gates |
| EV-3 | AW2 evaluation (once) | P1 | EV-2 pass | 150–250k | as EV-2 | final verdicts |

### 9.2 Recommended order (one heavy agent at a time, as the full plan's §7.2 records)

EV-1 → AP-0 → WD-0 → WD-4 → AP-1 → AP-2 → AP-3 → WD-1 → AP-4 → AP-6 → AP-9 → WD-2 → WD-3 → WD-7 → X-2 → WD-9 → *(phase-2 fixture
gate)* → AP-8 → AP-7 → AP-5 → AP-10 → WD-5 → WD-6 → WD-8 → X-1 → freeze F′ → EV-2 → EV-3.

AP-0, WD-0 and WD-4 depend on nothing from the slice and are the cheapest. They go first in phase 2.

### 9.3 Token totals (agent tokens; the observed 180–550k per job [C, full plan §7.1] bounds each job)

| group | items | tokens |
|---|---|---|
| APEX P1 | AP-0, 1, 2, 3, 4, 6, 9 | 0.94–1.58M |
| APEX P2 | AP-5, 7, 8, 10 | 0.45–0.77M |
| Weirdness P1 | WD-0, 1, 2, 3, 4, 7, 9 | 0.52–0.89M |
| Weirdness P2 | WD-5, 6, 8 | 0.39–0.68M |
| Combined | X-1, X-2 | 0.27–0.45M |
| Evaluation | EV-1, 2, 3 | 0.50–0.85M |
| **Total** | | **≈ 3.1–5.2M** (≈ 3.3–5.4M with review jobs) |
| **First tranche** (P1 + X-2 + EV-1/EV-2) | | **≈ 1.9–3.3M** |
| if the slice stopped before S3 | + S1–S3 equivalents | + 1.0–1.9M [C, slice plan §6] |

**Runtime and compute.**
- APEX on USX now: 453 ms wall [C]. With AP-6 the joint search should stay within the existing 300 s CPU child [A]; it is measured
  at the fixture gate.
- Campaigns are machine time, not tokens. The slice's per-instance estimates apply [C, slice plan §3.3].
- Weirdness v1 should stay ≤ 30 s per run with the caps [A; v0 took 17 s on H2, C].

### 9.4 Approval gates (in order)

| gate | what | before |
|---|---|---|
| G-AW-D | the owner approves this design and chooses: after G7, or the isolated parallel branch | anything else |
| G-AW0 | AW-v1 preregistration frozen: rules, thresholds, fixtures, gates of §7.4, held-out selection output (names only), author arrangement | any phase-2 code |
| G-AW-SEAL | AW1 and AW2 authored, validated, sealed (the slice's machinery, new sessions) | the AW1 evaluation |
| G-AW-MIG | promotion of the Weirdness identity, substrate rows, and any recall or lesson tables (the full plan's B-bundles) | WD-9 merge |
| G-APEX′ | each new APEX target (AW instances are covered by the AW-v1 approval; R-AW and N-AW each need one) [C, `shadow-target.ts` eligibility is per-target] | AW1 run |
| G-AW-FIX | phase-2 fixture gates pass (every P1 item's numbers in §9.1) | P2 work |
| G-AW1 | AW1 results and the decision; AW2 opened only on pass | EV-3 |
| G-SHADOW-EXIT | ending APEX shadow mode: a separate owner decision after both sets pass | never automatic |
| G-W-PROMOTE | Weirdness from experimental to default stage | after AW2 pass only |

---

## 10. Risks (beyond the per-item risks)

| risk | impact | mitigation |
|---|---|---|
| Trust widening (summaries, regions, proxy routing) creates false APEX claims | false leads | hash-keys, forge differential checks, recipe-only routing, EVM replay of every claim, shadow mode |
| Both parser engines share a misreading and "agree" | false confidence | substrate label; agreement never counts; EVM required for tier 2 |
| Exchange contaminates solo arms | unique-contribution numbers inflated | solo arms run with the exchange off; `C′−exchange` ablation; placebo |
| Recipe dependence: real protocols need human recipes | results not automatic | R-AW measures recipe-validation rate; human corrections recorded as `human_authored`; sealed sets carry their own scripts [C] |
| Authors of AW sets learn the rule texts | contamination | rule texts never in the author kit; new sessions; canary grep as in the slice [C] |
| The slice stops | dependencies missing | +1.0–1.9M tokens to build S1–S3 here, or stop |
| Over-engineering before evidence | sprawl | P1 only until the fixture gates; P2 only on evidence from AP-10's work queue and AW1 |

---

## 11. Decisions needed from the owner

1. **Sequencing**: after the slice verdict (G7, recommended), or an isolated parallel branch that is never merged before G7.
2. **AW1/AW2 authoring**: reuse the slice's isolated environment and author kit with new author sessions (recommended), or another
   arrangement.
3. **Held-out real code**: approve the R-AW and N-AW selection rule (§7.3), including the exclusion list, and the per-target APEX
   approvals.
4. **H2 (smartbugs-curated) for v1 development**: allow it as a *count-only regression check* (noise reported as development, never
   as evidence), or keep it fully untouched as reserved (the library design reserves it from retrieval [C]).
5. **Scope of APEX trust extensions**: approve AP-3's OZ summary list and AP-5's canonical-only region rule, or narrow them.
6. **The Weirdness W7b NatSpec phrase list**: approve a fixed list, or defer W7b.
7. **Migration bundles** needed by WD-9 (identity row, substrate rows): when to promote.
8. **Fable 5.2 reviews** (as the stored preference records, asked first): recommended for the AW-v1 preregistration and for any
   suspected real vulnerability; Opus 5.5 otherwise.

---

## Owner decisions (2026-11-29) — binding on the AW-v1 preregistration

Recorded verbatim in substance. The AW-v1 preregistration is to be drafted **after the USX slice has produced its verdict**, and must
apply every item below. Until then this plan is design only: no code, no sealed sets, no change to any USX arm, no sealed-material
access, no deployment, no live-target research.

| # | Decision | Effect on this plan |
|---|---|---|
| D1 | **Sequencing:** run only after the USX slice verdict (G7). No improvement from this plan enters any USX evaluation arm. | The "parallel isolated branch" option is withdrawn. |
| D2 | **Sealed sets:** reuse the USX benchmark machinery, with **new independent authoring sessions, new sealed sets (AW1, AW2) and independent evaluation**, under the same isolation requirements as the slice. | §7 author arrangement fixed. |
| D3 | **Real protocols (R-AW):** a fixed, preregistered selection rule giving meaningful architectural diversity, applied **without looking at expected vulnerability outcomes**. **Each target needs the owner's explicit approval before any investigation.** Passive source-code analysis only, unless separately approved; no transactions, no exploitation of live deployments, no submissions. | Per-target approval gate added before any R-AW run. |
| D4 | **SmartBugs:** count-only regression checks allowed. No retrieval of individual findings into the engines, no tuning against individual answers, never counted as new discoveries, no contamination of sealed sets, and its reserved status in the knowledge-library design is preserved. | Regression use only; excluded from every claim. |
| D5 | **APEX trust extensions:** accepted — pinned OpenZeppelin summaries for the relevant versions, validated against actual Foundry execution, and **standard-pattern** diamond storage only. No trust for arbitrary custom storage patterns without separate evidence and evaluation. | AP-3 and AP-5 scope fixed. |
| D6 | **NatSpec contradiction rule (W7b):** deferred until its phrase definitions and false-positive behaviour can be evaluated properly. | W7b removed from AW-v1. |
| D7 | **Evidence policy:** Foundry records **`weakens`**, never `contradicts`, until a stronger status has its own separately designed and approved evidence requirements. | Every "`contradicts`" in §3 (AP-9), §5 and §7 becomes `weakens` in the preregistration. |
| D8 | **Independent review:** a Fable 5.2 review of the AW-v1 preregistration **before it is frozen**, covering evaluation fairness, baseline independence, held-out selection, positive and negative controls, false-positive calculations, unique engine contribution, ablation and placebo design, statistical power, and cost and execution limits. | Added as a gate before G-AW0. |
| D9 | **Preserve existing work:** Weirdness v0 stays frozen and available as a baseline; existing APEX behaviour and results are preserved for comparison; **every improvement has a measurable before-and-after evaluation.** | The arms table (§7.1) must include an explicit **APEX-current solo arm** (the engine as it is today) beside APEX-improved, and Weirdness v0 beside v1. |
| D10 | **Execution restrictions:** design and planning only until the owner approves the AW-v1 preregistration after the slice is settled. | — |
