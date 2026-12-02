# Local real run 2: crytic/not-so-smart-contracts with the REAL pinned Slither and the APEX shadow (interim, stages 1–3)

**What this is.** This is the same real investigation as [local-real-run-1](../local-real-run-1/README.md). The repository is the
same public teaching repository at the same commit, and the run went through the same intake, the same remote worker (option D) and
the same API. Two engines were added inside the SAME run:

- the existing `slither_scan` stage, running the **real, checksum-verified Slither 0.11.3** in the C4 sandbox
  ([c4-tools-image.md](../../architecture/c4-tools-image.md));
- the **APEX shadow** stage, under the owner's local-development approval of this one target (`shadow-target.ts`).

This is a capability check on deliberately vulnerable examples. **It is NOT a discovery**, nothing here is eligible for any bounty,
and no finding is confirmed by anything in this run.

**Source label.** Real repository content (`crytic/not-so-smart-contracts` @ `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`) was
served by the local GitHub stand-in, as in run 1. The D2 tree verification checked against the stand-in, not against GitHub.

Reproduce it with `scripts/tools-image.sh build`, `npm run build`, then:

```
TEST_DATABASE_URL=… npx tsx scripts/local-research-demo.ts --clone <clone> --repository crytic/not-so-smart-contracts \
  --commit 020dbdbde3e0c2e8de5f3944e7455e438b0995d5 --out docs/research-runs/local-real-run-2 \
  --slither-scan --tools-root "$(scripts/tools-image.sh path)" --apex-shadow --apex-approved-by owner --no-screenshots
```

**Disclosures.**
- Intake never offers APEX, so with `--apex-shadow` the run was created through `createRepositoryResearchRunIn`. That is the same
  insert the intake performs, with `slitherScan` and the local target's defined scope, on the disposable database.
- The API and the worker ran with `NODE_ENV=test` and `AGENTSMITH_APEX_LOCAL_DEV_TARGET`.
- No migration was applied. No screenshots were taken in this interim run.

## The run

| | |
|---|---|
| run | `a38898e1-89f8-4fc1-a769-0dea217f2613`, succeeded in 44 s; snapshot `86bed2a7-…`, 47 files, manifest `b0d4fb23…` (identical to run 1) |
| stages | acquire 0.5 s → analyze_structure 0.6 s → **slither_scan 38.9 s** → challenge_leads 0.4 s → build_dossier < 0.1 s → **apex_shadow 2.3 s** |
| shared model | `f9a4a22d…` (identical to run 1). Slither, the challenge stage and APEX each read it **by hash, re-hashed on read**. APEX's 25 inputs all matched the model's inputs |
| hypotheses | 93 = 35 structural (exactly run 1's 35) + 58 Slither, in **83 investigations** (lead-key scheme 2) |
| evaluations | 93: structural leads 7 supports, 28 inconclusive (unchanged from run 1); Slither leads 1 supports, 1 weakens, 38 inconclusive, 18 `no-independent-validator` |
| contradictions | **0 `contradicts`** (Foundry did not run; P1/P2 not implemented); 1 `weakened_by_another_engine` |
| Slither tool record | `slither@0.11.3`, `verified: true`, manifest of 6 binaries/trees by sha256, sandbox `network: none` with its limits, 313 detections (245 informational, counted, never stored), raw output sha256 `88782c75…` (larger than 1 MiB, not stored as a blob) |

## Engines that ran

| engine | family | ran? | contributed |
|---|---|---|---|
| Structural Analysis (`solidity-structural-specialists@1`) | agentsmith-solidity-parser | yes | 35 hypotheses (same as run 1) |
| Slither 0.11.3 (real, sandboxed) | slither-ir | yes: 19 files compiled, 6 file abstentions | 58 hypotheses |
| Execution validators (challenge_leads) | agentsmith-solidity-parser | yes | 93 evaluations, over both producers' leads |
| APEX shadow (`apex-state-explorer@0-prototype`) | apex | yes, measurement only | 3 would-be hypotheses, **never stored, never counted** (see the APEX section) |
| Foundry, Echidna, Mythril, Semgrep, anomaly, AI | — | no | — |

## Per investigation: contributing engines and families

| generator families | investigations | classes |
|---|---|---|
| structural only | 29 | access-control 14, unchecked-call 7, reentrancy 3, initializer 3, selfdestruct 2 |
| Slither only | 48 | reentrancy 22 (13 of them `reentrancy-unlimited-gas`/`-events`/`-benign`, Informational or Low), strict-equality 7, missing-zero-check 7, unchecked-call 4, access-control 3 (`arbitrary-send-eth`), divide-before-multiply 2, uninitialized-state 1, locked-ether 1, selfdestruct 1 (`suicidal`) |
| **both** | **6** | unchecked-call 4, reentrancy 2 |

Of the 29 structural-only investigations, 9 are in files Slither could not compile (WalletLibrary.sol ×7, theRun.sol ×2). The
other 20 are in compiled files. Most are access-control issues (unprotected owner writes, wrong constructor names), and the mapped
Slither detectors do not cover them.

## Agreements: cross-family independent GENERATION, not validation

These six investigations are the same lead key, raised by both producers independently. **Two engines raising the same issue is
not evidence that it is real**, and the dossier labels it `independent_generation: true` only. The validator column is the
challenge stage's own evaluation.

| investigation | class | structural | Slither | validators |
|---|---|---|---|---|
| `ff3649e0` Reentrance.withdrawBalance (Reentrancy.sol:17) | reentrancy | call before write | reentrancy-eth | supports both → `corroborated_same_family` (the validator shares the structural family) |
| `46529790` Private_Bank.CashOut (PrivateBank.sol:32) | reentrancy | call before write | reentrancy-eth | inconclusive on both; the honeypot's hostile `Log` is outside both models |
| `09705bb4` SecureAuction.withdraw (auction.sol:51) | unchecked-call | send unchecked | unchecked-send | **supports the structural lead, inconclusive on Slither's** (see disagreements) |
| `6c084166` KingOfTheEtherThrone.sweepCommission | unchecked-call | send unchecked | unchecked-send | inconclusive on both |
| `9a6c34c3` Rubixi.collectAllFees (Rubixi.sol:78) | unchecked-call | send unchecked | unchecked-send | inconclusive on both |
| `c106e32e` Rubixi.collectPercentOfFees (Rubixi.sol:96) | unchecked-call | send unchecked | unchecked-send | inconclusive on both |

Nine more cross-family pairs share a function and class, but their mechanisms differ, so the identity rules kept them apart:

- **uncertain** (they share some root-cause statements, not all): LCOpenTimeout and LedgerChannel.deposit (reentrancy),
  KotET.claimThrone (unchecked-call), ReentranceExploit.get_money (selfdestruct, one side has no mechanism anchor);
- **related** (distinct mechanisms in the same function, or different classes at the same statement): LCOpenTimeout,
  consensusCloseChannel (access-control vs arbitrary-send-eth), Rubixi.collectFeesInEther, collectAllFees and collectPercentOfFees
  (reentrancy vs unchecked-call).

This is correct C2 behaviour: nothing was merged on a guess. It also means "agreement" is under-counted where the two engines
describe one issue at different granularity (e.g. SpankChain `LCOpenTimeout`, the documented reentrancy, which both producers raised).

## Disagreements and contradictions

1. **`weakened_by_another_engine` (the only formal contradiction).** Slither's `reentrancy-unlimited-gas` on `DosAuction.bid` was
   weakened by `reentrancy-execution-validator`: "the re-entrant transaction reverts (require failed: msg.value > currentBid)". The
   issue the repository documents here is DoS, not reentrancy. The detector is mapped to class `reentrancy`, so it was challenged as
   reentrancy.
2. **The validator disagrees with itself across producers (SecureAuction.withdraw).** On the same lead key, the
   unchecked-call validator says `supports` for the structural lead and `inconclusive` for Slither's. The difference is the span:
   Slither anchors the whole function, the structural lead anchors the send. Open item: the challenge should evaluate the
   investigation's mechanism, not each producer's span.
3. **APEX against Slither (KOTH).** APEX's would-be counterexample on `CEOThrone.withdraw` treats the shadowed `owner` as one
   variable. Slither's (informational, unmapped) `shadowing-state` detection says the variables are distinct, and that makes the
   counterexample very likely false. Details are in the APEX section. Nothing records this as a contradiction: APEX output is never
   stored as a hypothesis, and informational Slither detectors are only counted.
4. **APEX against structural and Slither (Reentrance).** APEX ACCEPTED the invariant "the attacker never receives more than it sent"
   for `Reentrance`, where both producers raise a reentrancy. APEX's actor model has no re-entering attacker contract, so this is a
   limitation of its search, not a refutation. It is not counted.
5. Slither raised a reentrancy (`reentrancy-unlimited-gas`, Informational) on `Reentrance.withdrawBalance_fixed_2`, one of the
   repository's FIXED variants. The validator was inconclusive (`modifier constant is not defined`). This is a likely detector
   false positive.

## Abstentions

| engine | abstentions |
|---|---|
| Slither (per file, recorded in `slither_scan.output.compilations`) | `no_pragma` ×4: theRun.sol, Lottery.sol, DAO.sol, `variable shadowing/inherited_state.sol`. No compiler is guessed. `compile_failed` ×2: **list_dos.sol** (no 0.4 compiler accepts `require(x.transfer(..))`: "Invalid implicit conversion from tuple() to bool"); **WalletLibrary.sol** (0.4.26, then 0.4.15, both fail with "Identifier not found: invalidJumpLabel", which was removed in 0.4.12, older than any pinned solc). Compiled: 18 files with 0.4.26 and SpankChain.sol with 0.4.15 (its exact pin). |
| Execution validators | 66 `inconclusive` (28 structural, 38 Slither): the validator abstained on scenarios it cannot model |
| No independent validator | 18 Slither leads of classes no validator examines (strict-equality, missing-zero-check, divide-before-multiply, locked-ether, uninitialized-state): `no-independent-validator / inconclusive` |
| APEX | 37 abstentions, by feature: other 21, hashing 7 (`sha3`), other-contract 4, array 3, external-call 2. Also 11 contracts abstained at deployment and 12 have no entry points |

## APEX's contribution (recorded separately; measurement only, never evidence)

**Coverage.**

| measure | numerator / denominator |
|---|---|
| contracts explored | 28 / 51 deployable |
| in-scope files with an explored contract | 22 / 25 |
| entry points completed | 46 / 114 |
| statements reached | 133 / 554 |
| guards exercised on both sides | 22 / 165 |
| frontier states dropped under the budget | 6,944 / 15,998 |

The run cost 2.0 s wall time, 158 MB peak RSS and 15,706 interpreted transitions. Three files have no explored contract:
Lottery.sol, RaceCondition.sol and KingOfTheEtherThrone.sol.

**Where it abstained (feature, file:line).** The 0.4-era syntax drives most of it:

- `other`: the `constant` function modifier is "not defined" (7 sites, e.g. theRun.sol:114), and `finney` is an unknown identifier
  (theRun.sol:41). Events called without `emit` (`Transfer`, `Approval`, `Deposit`, `PayOut`) are treated as unresolved calls.
  Constructor parameters are not modelled (TokenERC20, HumanStandardToken ×2, RaceCondition).
- `hashing`: `sha3` (7 sites).
- `other-contract`: `new` (DAO.sol:294) and the interface cast `Log` (PrivateBank.sol:13).
- `array`: `.length` members (list_dos.sol:8 and :35, WalletLibrary `_owners.length`).
- `external-call`: a send or call to a non-actor zero address (auction.sol:16).

The shared model predicted `block`, `inline-assembly`, `proxy` and `struct`, but the gate never reached them. It observed `other`,
which the model did not predict.

**What APEX found that structural analysis and Slither did NOT** (compared by function, mechanism and class: APEX output is not keyed, and no stored investigation has the same function
and class as any of the three):

| would-be hypothesis | assessment |
|---|---|
| `Overflow.add` (integer_overflow_1.sol:6): `add(1e18)` then `add(2^256-2)` wraps `sellerBalance` back toward its deployed value (fully modelled, no approximation) | **A real, documented example** (the repository's integer_overflow). Neither structural analysis nor Slither raised it: there is no overflow rule, and Slither 0.11.3 has no 0.4 overflow detector. This is the only new relationship. |
| `CEOThrone.withdraw` (KOTH.sol:27): `owner0:Stake()` → `attacker:Stake()` → `attacker:withdraw()` gives the attacker more than it sent | **Very likely a false lead.** `withdraw`'s `onlyOwner` reads `Ownable.owner`, and `Stake` writes the shadowing `CEOThrone.owner` (that is the honeypot). APEX treats them as one variable. Structural analysis raised the literal access-control lead on `Stake` (KOTH.sol:22), and its validator "supports" that literal reading. Not settled here: a Foundry test would settle it (stage 4). |
| `ReentranceExploit.deposit` (ReentrancyExploit.sol:12): the deployer's `deposit(attacker)` sends ether to the attacker | **A false lead.** The caller chooses the recipient and pays it, by design. |

**Its limitations here.**
- The pre-0.5 syntax it does not model (`constant`, `sha3`, `finney`, events without `emit`, constructor parameters).
- No re-entering attacker contract, so it cannot see reentrancy.
- Variable shadowing is not modelled.
- 43% of frontier states were dropped under the budget.

**APEX does not mostly abstain on this code** (28 of 51 contracts explored). Where it did not abstain, its fidelity on 0.4 semantics
(shadowing) produced one false lead out of three.

## Real failures fixed (each with a regression test)

1. **The local worker could not start Slither.** The stage abstained honestly (`tool_unavailable: TOOL_HOST_UNAVAILABLE`), because
   `scripts/local-research-worker.ts` never registered the tool host. Fix: it registers the host. A test pins that the production
   worker entry points and the server never do (`tools-c4.test.ts`).
2. **Several instances of one detector in one function** (SpankChain `consensusCloseChannel`: 3 × incorrect-equality; KotET
   `claimThrone`: 6 × divide-before-multiply) produced hypotheses with the same identity and different rationales. The research store
   refused them, and the whole stage FAILED. Fix: `groupInstances`. There is one lead per (detector, anchor), its rationale lists
   every instance, and its mechanism is the union of their statements.
3. **Slither 0.11.3 with `--json -` prints nothing on InvalidCompilation**, so the per-file abstention carried no reason. Fix: one
   diagnostic re-run without `--json` records the compiler's first error. A file that the highest pinned solc rejects is retried with
   the next lower one its pragma allows, and every attempt is recorded (`failed_attempts`).
4. (Found during the build.) For 0.4.26 the GitHub release asset `solc-static-linux` is not the published solc-bin build. The
   checksum check refused it, and the lock now names the solc-bin file.
5. (Found during the build.) Running Slither `--version` as root wrote `__pycache__` into the image, and the tree verification
   caught it. Fix: `PYTHONDONTWRITEBYTECODE` at build time. In the sandbox the image is read-only and the tool is not root.

## Files

`records.json`, `hypotheses.json`, `evidence.json`, `dossier.json` and `dossier.md` are as in run 1. Also in this folder:
- `apex-shadow.json`: the APEX shadow step and its worker-reported record;
- `tools-verify.txt`: `scripts/tools-image.sh verify`;
- `sandbox-evidence.txt`: the sandbox probes and the real-tool tests.

## Verification (at commit 83131a4)

- `npm run verify`: exit 0. Unit tests 1,339 passed and 11 skipped. Integration tests 493 passed and 1 skipped, both as owner and
  as the restricted role. The sandbox and real-tool tests skip there because no `AGENTSMITH_TOOLS_ROOT` is set. They were run
  separately with the image (19/19, `sandbox-evidence.txt`).
- `bash eval/verify-frozen.sh`: all candidates, results and manifests verified.
- Structural eval totals (tp/fp/fn/tn) are unchanged:

  | corpus | totals |
  |---|---|
  | dev | 17/0/0/14 |
  | heldout | 18/0/0/29 |
  | heldout2 | 31/8/6/51 |
  | heldout3 | 21/1/10/47 |
  | heldout4 | 20/1/18/40 |
  | benchmark-b | 0/0/8/8 |

## Not done in this interim run

- Foundry reproduction (stage 4).
- Screenshots.
- A test that settles the KOTH and Overflow APEX leads. (Done in stage 4, below.)
- Evaluating by investigation mechanism instead of by span (disagreement 2).

---

# Stage 4: Foundry reproduction in the loop (owner-approved)

**What ran.** Stages 1–3 were re-run, and then a reproduction round was appended to the SAME run:
- run `a30aa896-2791-4865-b91b-503a613e517b`, snapshot `c4cfe81c-…`;
- the same 93 hypotheses in 83 investigations, and the same shared model `f9a4a22d`, as the stage-3 run.

The files in this folder (`records.json`, `hypotheses.json`, `evidence.json`, `dossier.*`, `apex-shadow.json`) now come from this run.
Stage-3 run `a38898e1` gave identical stage-3 numbers. `records.json` was read back before the round was appended; `reproduction.json`
holds the round. The round was run twice in total, in two full runs, and gave identical outcomes both times.

Reproduce it with the stage-3 command plus `--reproduce`. Its records are:
- `reproduction.json`: targets, author step, validate step, the 0016 views, decision, effort, APEX measurements;
- `reproduction-raw/`: every generated harness and every raw forge stdout, named by sha256;
- `qualification.txt`: the template qualification on real forge.

**Disclosures.**
- The **draft migrations 0009 and 0010** were applied to the demo's **disposable** database only. The demo creates and drops that
  database; db/migrations was not touched.
- The two reproduction steps ran in **direct mode** in the demo process (`local-tools-worker`). The stages before them ran on the
  remote worker (option D). No worker submitted a verdict to the API.
- The decision appending the round is a recorded **human** decision (`research_decisions`, `decided_by_kind = human`, mode
  `manual`), because the coordinator chose the targets.
- No AI call was made. No live chain and no RPC were used.

## How reproduction is built

**Preregistration: commit `a2a3552`, before any target run.**
- Registry sha256 `da56c71f…`; digest of the three preregistered sources `acaf8116…`.
- Files: `apps/api/src/engine/reproduction/registry.ts` (oracles, templates, actors, values, cheatcode allow-list),
  `template-author.ts` and `derive.ts`.
- They are unchanged since: `git diff a2a3552` on the three files is empty.
- Every evaluation carries `foundry-forge@1.5.1+oracle-da56c71fc8c3`.

**Templates.**

| template | class | primary oracle | controls | use |
|---|---|---|---|---|
| T-AC-ROLE@1 | access-control | O-PRIV-B: behavioural privilege gain (O-STATE and O-PROFIT-NET observed too) | C-NOOP, C-PRIV | evidence |
| T-UC-SEND@1 | unchecked-call | O-SILENT: a rejecting recipient's credit is lost | C-NOOP, C-HONEST | evidence |
| T-OVF-WRAP@1 | integer-overflow | O-WRAP: a storage word decreases after a pure add (layout-free scan of slots 0–15) | C-NOOP, C-HONEST | **measurement only** |

**Qualification (C-TWIN), on real forge, on self-authored fixtures** (`testing/qualification/`, `qualification.txt`):

| template | vulnerable fixture | twin |
|---|---|---|
| T-AC-ROLE | AcVuln: supports (control) | AcSafe: weakens (`mechanism_rejected_by_contract`); AcShadow: weakens (`consequence_not_demonstrated`) |
| T-UC-SEND | UcVuln: supports (loss) | UcSafe: weakens (`mechanism_rejected_by_contract`) |
| T-OVF-WRAP | OvfVuln: fired | OvfSafe: not fired |

**Independence of the author.**
- `template-reproducer@1` is deterministic: its family is `template-rules` and its method is preregistered templates over the compiler ABI.
- Its whole input is the lead's anchor (file, contract, function name, taken from the recorded lead key with lines and mechanism
  dropped), the class, and the compiler's ABI and creation bytecode.
- It reads no claim, rationale, span, line, evaluation, review or detector text (`ALLOWED_INPUT_FIELDS`, tested).
- It uses the compiler ABI, NOT the parser's shared model (option OD-9).
- 0016 cannot record a test author (`analysis_identities.role` has no such role), so its identity is in the step output.

**Old Solidity.**
- The target is NEVER recompiled by forge and never rewritten.
- The anchor's file is compiled by the pinned **solc 0.4.26** in the sandbox (`--combined-json abi,bin`, chosen by pragma).
- The 0.8.28 harness (forge 1.5.1, forge-std 1.9.7) deploys that ORIGINAL creation bytecode with `create`.
- Both compilers are recorded: target solc 0.4.26 `5d577b3f…`; harness solc 0.8.28 `9a0fb7e0…`; forge `a39fc191…`; forge-std
  tree `821f2285…`.

**Outcome derivation.**
- Each observation is a pair of tests, `_yes` and `_no`. Exactly one must pass, otherwise the result is `harness_failed`. That is why
  forge exits 1 by design.
- Both runs must agree. Every needed control must pass.
- An oracle that does not fire is at most `weakens`. `contradicts` is never written.
- Raw stdout, exit codes and stderr tails are in the validate step's `tool` record.

## (1) Technical success, per target

| target | executed? | outcome | control results | reason |
|---|---|---|---|---|
| **(c) SecureAuction.withdraw**, structural lead `d69e050a` | yes: 2 identical runs, about 1.4 s each | **supports**, effect tier loss | C-HONEST passed (an accepting recipient with the same `bid` credit is paid); C-NOOP passed (no gain without the call) | O-SILENT fired: the rejecting recipient's `withdraw` completed, it received 0, and its credit is gone. After `vm.etch` makes it accepting, its second `withdraw` also pays 0, so the value is retained by the contract |
| **(c) SecureAuction.withdraw**, Slither lead `75566439` | yes (same harness bytes, run separately) | **supports**, tier loss | as above | identical observations |
| **(b) CEOThrone.Stake** (KOTH), structural access-control lead `79d550fe` | yes: 2 identical runs | **weakens** (`consequence_not_demonstrated`) | C-PRIV passed: the deployer's `withdraw` succeeds and the deployer's `Stake` succeeds. C-NOOP passed | The attacker's `Stake` is accepted, and the getter `owner()` then returns the attacker (O-STATE: state change). But the attacker's `withdraw` still reverts (O-PRIV-B not fired), because `onlyOwner` reads the shadowed `Ownable.owner` |
| **(a) Overflow.add** (APEX shadow only) | yes: 2 identical runs on the 0.4.26 bytecode | **measurement: O-WRAP fired**, never an evaluation | C-HONEST passed (`add(1)` after `add(1 ether)` lowers no word) | `add(type(uint256).max)` after `add(1 ether)` lowered a storage word: the accumulator wrapped |
| (b′) APEX `CEOThrone.withdraw` counterexample | measured from the (b) runs | **measurement: O-PROFIT-NET not fired** (`mechanism_rejected_by_contract`) | C-PRIV passed | The attacker ends with less ether than it started with. The APEX path (Stake then withdraw) is rejected by the contract's own `onlyOwner` |
| APEX `ReentranceExploit.deposit` | **no** | not attempted | — | no preregistered template fits (the anchor takes an address, and the paying caller chooses the recipient) |

## (2) Architectural success

**(a) Did one engine discover something another missed? Yes.**
- APEX's would-be lead `Overflow.add` was raised by neither structural analysis nor Slither (stage 3).
- The EVM measurement now shows the wrap on the original bytecode.
- Caveat: the system did not retain it as a lead. A shadow output has no stored identity (see d).

**(b) Did an independent mechanism reproduce that discovery? Partly.**
- **For Overflow.add: partly, as a measurement only.** A different family (`evm-execution`) executed it, with a template author that
  read only the compiler ABI. But it is not an evaluation, by design: APEX output must not become evidence. So 0016 has nothing to
  count.
- **For SecureAuction.withdraw (found by two engines): yes.** Both leads have a `foundry-forge` `supports`. `evaluation_independence`
  gives relation `cross_family` for both:
  - structural lead: `hypothesis_independence.independently_supported = true` (cross 1, same 1);
  - Slither lead: `independently_supported = true` (cross 1).
  - The dossier investigation went from `corroborated_same_family` to **`supported_cross_family`**.
- Shared component, stated: the Slither lead and Foundry both rely on solc.

**(c) Did different engines challenge each other's conclusions? Yes, and two disagreements were resolved.**
- **KOTH:**
  - Stage 3 had these views:
    - the structural lead on `Stake` was "supported" by the parser-family validator;
    - APEX claimed a profit path;
    - Slither's informational `shadowing-state` pointed the other way.
  - EVM execution settles it in Slither's direction. The getter changes (state change only), but no privilege and no profit follow.
  - The dossier records `weakened_by_another_engine` (cross-family: foundry-forge against the structural lead). The investigation is
    `weakened`.
  - 0016 `hypothesis_independence`: `independently_supported = false`, `corroborated_same_family = true`. Both rows stay on record;
    the evaluators differ, so "latest wins" hides nothing.
  - APEX's counterexample is recorded as a measurement that did not fire.
- **SecureAuction:**
  - In stage 3 the parser validator said supports for one lead and inconclusive for the other, on the same issue.
  - Foundry gives the SAME outcome for both leads, from the same harness bytes. The validator's span-dependence remains, and is now
    visible beside a result that is independent of spans.
- **Left open:**
  - APEX's `ReentranceExploit.deposit`.
  - Slither's correct `shadowing-state` call is not credited anywhere: it is an unmapped informational detector.

**(d) Is the evidence retained for future investigations? Partly.**

| record | stored where | can a later run find and act on it today? |
|---|---|---|
| hypotheses, evaluations (evaluator version, input digest, rationale with observations) | 0007 tables, plus the 0016 views (real migrations) | yes, by hypothesis; independence per hypothesis |
| raw forge outputs and harnesses | `research_blobs` (sha256 in the step outputs) | yes, by hash |
| lead keys (identity across snapshots) | step outputs only (`lead_keys`); no table (draft c2) | only by scanning step outputs |
| decision and effort | `research_decisions` and `research_effort` (drafts 0010 and 0009) | only where the drafts are applied (disposable databases here) |
| research memory (`research_coverage`, `hypothesis_outcomes`, `missed_in_runs`, 0009) | **not written by this round** | no |
| APEX measurements (Overflow, KOTH profit) | **this folder only** (`reproduction.json`) | no: not in the database |

Missing before this is automatic:
- a lead-key table;
- 0009 and 0010 as real migrations (owner decision);
- a measurement record for shadow engines;
- result reuse by (oracle, input digest) (OD-8);
- promoting a shadow observation into a registered question with its own provenance;
- the loop choosing this test author by itself (`template-reproducer` is not in the capability registry yet).

**(e) Did the system separate genuine discoveries from false positives and uncertainty? Partly.**
- **Overflow.add:** measured as fired. It is a genuine documented issue, but it is classified only as a measurement: no hypothesis
  exists, so the dossier does not show it as a discovery.
- **APEX CEOThrone.withdraw:** measured as rejected by the contract, i.e. a false lead, correctly. It is recorded in this folder only.
- **The structural KOTH lead:** correctly downgraded to `weakened` (state change, no privilege). It was not called false: the
  unguarded write is real.
- **ReentranceExploit.deposit:** not attempted, so it is unclassified.
- **SecureAuction:** both leads are supported at the **loss** tier, which the wording keeps distinct from a control or state tier.
- **Not yet:** the dossier has no place for shadow measurements, so a dossier reader does not see the APEX outcomes.

## What we learned

- **Deterministic, ABI-only templates reproduce real 0.4-era behaviour** against the original bytecode. A behavioural privilege
  oracle separates "a state change" from "a privilege" (KOTH). The parser-family validator and APEX both missed that distinction;
  Slither's informational detector had it.
- **An independent family resolves disagreements** when the oracle is preregistered and controlled. It never needs `contradicts`.
- **The virtualenv digest depends on the install path**, so the image path is now fixed by the lock.
- **0016 counts evaluators, not oracles.** That is fine with one Foundry row per hypothesis. A second oracle on the same hypothesis
  would hit "latest wins" (OD-8).

## What failed or was fixed in stage 4

- The production-build import scanner flagged the Solidity `import` line inside the author's template string. The reproduction module
  is now excluded from the production build (it only serves local tool runs, A39).
- A rebuild at another path changed the virtualenv digest. The image path is now fixed by the lock (re-recorded, then reproduced by a
  clean rebuild).
- forge-std is pinned by git commit `77041d2c` (tag v1.9.7, src tree `c72f8808`) and then by the sha256 of the installed tree:
  github.com archives are blocked, and `git clone` works.
- No template needed a change after preregistration.

## What must happen next

- Owner decisions:
  - recording shadow measurements and registered questions in the database;
  - a lead-key table;
  - 0009 and 0010;
  - OD-8.
- Credit or map `shadowing-state`.
- Templates for reentrancy (an attacker contract), and for anchors with arguments.
- Add `template-reproducer` to the capability registry, so the loop can select it.
- The forge attestation check.

## Verification (stage 4, at commit 74a2f32)

- `npm run verify`: exit 0. Unit tests 1,345 passed and 14 skipped. Integration tests 493 passed and 1 skipped, as owner and as the
  restricted role.
- `bash eval/verify-frozen.sh`: verified.
- Structural eval totals (tp/fp/fn/tn) are unchanged:

  | corpus | totals |
  |---|---|
  | dev | 17/0/0/14 |
  | heldout | 18/0/0/29 |
  | heldout2 | 31/8/6/51 |
  | heldout3 | 21/1/10/47 |
  | heldout4 | 20/1/18/40 |
  | benchmark-b | 0/0/8/8 |

- With `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image`, the sandbox, real-tool and reproduction tests (qualification
  included) gave 42 passed and 1 skipped. The skip is the old env-var-only real-Slither test.
- `scripts/tools-image.sh verify`: all 7 artefacts match the lock; the credential scan found 0 hits.
