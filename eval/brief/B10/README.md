# B10: a Foundry reentrancy template in a candidate registry 2

**DRAFT — awaiting Grok review.** Not preregistered until Grok passes it and it is committed. Nothing in production, the workflow steps or the frozen brain cycle uses it. No sealed set was read or graded, and no trial was launched.

Source: master plan B10. Grok said yes in grok15 F: "registry-2.ts beside the frozen registry.ts: its own sha256 and prereg digest, frozen files byte-identical with their shas stated in the commit, used only by a candidate path."

## Files

| File | Role |
|---|---|
| `apps/api/src/engine/reproduction/registry-2.ts` | Re-exports the frozen registry unchanged. Adds `T-RE-CALLBACK@1` and `O-REENTER@1`, `REGISTRY_2_SHA256`, `preregistrationDigest2()` and `FROZEN_FILES_SHA256`. |
| `apps/api/src/engine/reproduction/template-author-2.ts` | `authorTest2`: writes the reentrancy harness. For every other class it returns the frozen `authorTest` output unchanged. |
| `apps/api/src/engine/reproduction/derive-2.ts` | `derive2`: derives `T-RE-CALLBACK@1`. Every frozen template goes to the frozen `derive`. |
| `apps/api/src/engine/reproduction/candidate-2.ts` | `routeClass2` and `runTemplateReproduction2`: the frozen run path with the author and the derivation swapped. It reuses the frozen `compileTarget` and `runForgeTest`. |
| `scripts/brain-cycle/foundry-2.ts` | `anchorsOf2`, `foundryRunner2` and `reproduceVersion2`: the frozen lead-to-anchor path with registry 2's routing. It reuses the frozen `stableRun` and `verdictOf`. |
| `apps/api/src/engine/reproduction/registry-2.test.ts` | The tests (see below). |

`preregistrationDigest2()` hashes `registry-2.ts`, `template-author-2.ts` and `derive-2.ts`, in the same way as the frozen digest.

## What the template does (`T-RE-CALLBACK@1`, class `reentrancy`, oracle `O-REENTER@1`, evidence)

**Input.** The input contract is the frozen one: the anchor (file, contract, function), the class, and the compiler's ABI and creation bytecode. The frozen `checkAuthorInput` refuses any other field, so the lead's claim, rationale, span or lines can never reach the author. The harness deploys the original bytecode from the pinned solc and never recompiles it.

**Set-up.**
- `vm.warp(1700000000)`, then deploy as the deployer.
- **Credit functions** are every payable function other than the anchor whose name is not overloaded and whose inputs the argument policy covers.
- For each credit function, in ABI order, the receiver pays 1 ether and then the honest account pays 2 ether. This is the frozen T-UC-SEND@1 strategy, extended by the policy.

**Argument policy** (fixed before any run):
- `address`: the caller.
- `uint256`: the credit amount. That is 1 ether in the anchor call, and the ether sent in a credit call.
- Other `uintN` and `intN`: 1.
- `bool`: true.
- `bytesN`: `0x01` repeated.
- Anything else: abstain.

**Controls.**
- **C-HONEST.** An accepting receiver with the same credit calls the anchor once. It must be paid, which shows a value path exists.
- **C-SEQ.** The same accepting receiver then calls the anchor 2 more times, one after another. Its total gain over the 3 calls is the sequential total.
- **No C-NOOP (removed in review).** The first draft compared the receiver's balance with itself with no code in between, so it could never fire. Gain is measured from a baseline taken after crediting, and C-HONEST plus the matched 3-call sequential control (C-SEQ) carry the control role. Note: the frozen T-UC-SEND@1 in template-author.ts has the same vacuous C-NOOP line; it is frozen and left unchanged, flagged for the lead.

**Attack.** A `ReentrantReceiver` is credited the same way, armed with its own anchor call data, and calls the anchor with value 0. Each time it receives ether, its receive or fallback calls the anchor again with the same data and all remaining gas, up to `REENTRY_DEPTH = 2` times. A re-entrant call that reverts is caught and counted. It is never passed up.

**Oracle (`O-REENTER@1`).** It fires when all of these hold:
- the attack call completed;
- at least 1 re-entrant call completed;
- the receiver gained strictly more than the sequential total.

The effect tier is `loss` when that gain is also more than the receiver's own credit, and `state_change` otherwise.

**Outcomes** (`derive-2.ts`; the frozen gates come first):

| Condition | Outcome | Code |
|---|---|---|
| The two runs differ | inconclusive | `non_deterministic` |
| Not deployed, or an observation pair is broken | inconclusive | `harness_failed` |
| C-HONEST: the accepting receiver is not paid | inconclusive | `attack_not_executed` |
| The attack call reverted (C-HONEST succeeded: the witness) | weakens | `mechanism_rejected_by_contract` |
| No re-entrant call completed and at least 1 reverted | weakens | `mechanism_rejected_by_contract` |
| No re-entrant call completed and none reverted | weakens | `consequence_not_demonstrated` |
| `O-REENTER@1` fires | supports, tier `loss` or `state_change` | `oracle_fired` |
| Re-entry completed but no extra value moved | weakens | `consequence_not_demonstrated` |

A `supports` without verified tools becomes inconclusive `tool_unverified`. The template never produces `contradicts`.

## Abstain conditions (before forge runs)
- `input_invalid`: the input has a field other than anchor, cls and artefact, or the artefact has no creation bytecode.
- `no_template`: the class has no template in registry 2.
- `unsupported_by_model`, in any of these cases:
  - the constructor takes parameters;
  - the ABI has no external function with the anchor's name;
  - the anchor is overloaded;
  - the anchor is view or pure;
  - an anchor parameter is outside the policy;
  - there is no credit function.
- Compile failures abstain as in the frozen path (`old_solidity_not_compiled` and the others).

## What it does not claim
- It covers single-function, same-contract, ether-moving re-entry only. These are not modelled:
  - cross-function or cross-contract re-entry, where the callback calls a different function;
  - read-only re-entry;
  - ERC-777 or ERC-721 hooks and token (non-ether) balances;
  - re-entry through a delegatecall proxy.
- In those cases the template reports `weakens` (`consequence_not_demonstrated`) or abstains. That is a limit of the template, not evidence that the contract is safe.
- `weakens` is not `contradicts`. In particular, a contract that pays with `send` or `transfer` (2300 gas) gives `mechanism_rejected_by_contract` or `consequence_not_demonstrated`. This holds whether or not some other path in the contract is exploitable.
- The oracle compares against a sequential control with the same number of anchor calls. It does not prove which line is at fault, and it does not prove the lead's stated mechanism. The author never sees that mechanism.
- It has been tried on development data only: SmartBugs-curated library entries and their N-13 mutation twins. It has no recall or false-alarm figure. One example is a qualification check, not a rate.
- Only the cheatcodes on the frozen allow-list plus `warp` are used. `warp` is called once, with a fixed timestamp.

## Hashes

**Frozen files.** These were recorded before any edit at branch `claude/b10-registry2` (from `claude/brief-p1` 236f03b) and re-hashed after the work. They are unchanged, and `FROZEN_FILES_SHA256` in `registry-2.ts` is checked by a test.

| File | sha256 (before = after) |
|---|---|
| apps/api/src/engine/reproduction/registry.ts | d2892f32c31d5196079ca0d13e4209ba054cea791e3e2a4cbd4097159ad42ef1 |
| apps/api/src/engine/reproduction/template-author.ts | db9907ae41a7243f7503be2b3803717ad9ae86d1c1d8e8652f1f797c8ff0362e |
| apps/api/src/engine/reproduction/derive.ts | 9df891232eb04ccc5f94588fbf9343983e1e63fe3e5ea9e76e458e65f6165a38 |
| apps/api/src/engine/reproduction/run-template.ts | 07e0de51836363889426a571e7285b32947e712e7b12116182a66b2cfb103184 |
| scripts/brain-cycle/foundry.ts | 8bc325d7bf24cb668ae2b847beec95a57ffbf1b36fe6c5a86aa92fa2cfec0c5a |
| scripts/brain-cycle/cells.ts | 0bff0a1d4a2819f39d0aeabe9f353a6dc7776b22d589218580410cd3da351647 |
| scripts/brain-cycle/apex.ts | eab8603dbee8edaffd7d0d9d4d79097ce0c8df86aaf92767baf476cd1fbe3a93 |
| scripts/brain-cycle/experiments.ts | d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0 |

The frozen values are unchanged: `REGISTRY_SHA256` = da56c71fc8c3a2bbe374ebe43eb5f0625ac5e135922e1775a7d38494bc3c0f68 and `preregistrationDigest()` = acaf8116451348069f008971974f1d73b80f411584fbe4e1d0cb25e6429dbe97.

**New files and values (this draft).** Any edit after Grok's review changes them, and the commit states the final values.

| Item | sha256 |
|---|---|
| `REGISTRY_2_SHA256` | feb04ede837c3d1af067b2acb70f4883ed39918d2480659d476248d0dc07f328 |
| `preregistrationDigest2()` | aa833d5c7709561bbf7c869e87a2c23213b1094f77bbd9fbf3592aad5e79bb8d |
| registry-2.ts | 2ac02f67686c4ee8bc8b0210c6ff1540d63b5086632323e418cf857bb47cb000 |
| template-author-2.ts | 3a4973bdec015fd616919a180fdb9b6cc295a679dc302eaa5a88d6810ce5357c |
| derive-2.ts | 1697637cbedf8ec32450ce049deef00c688744e91f9f87a47f8575a3e33afb74 |
| candidate-2.ts | 7030c4d78dafe96d56bfd81a1787dd9ccd0a74c9235b65eb8e52bc6fedd63b25 |
| scripts/brain-cycle/foundry-2.ts | 96cb26d2c9d7ed4c7917440a43eb3cab68080919b0d5bfc60c09080df812ef95 |

## Tests (`registry-2.test.ts`, 16)
- **Frozen files.** Every frozen file equals its recorded sha256, and registry 2 re-exports the frozen templates as the same objects. Its own hash and digest are distinct from the frozen ones.
- **Importers.** Only the candidate files import any of the new modules.
- **Rendering.** The harness is rendered for these anchor shapes:
  - a no-input anchor with a payable no-input credit function;
  - a `uint256` anchor with an `address`-taking credit function;
  - a payable anchor with several credit functions and small int, bool and bytesN parameters.
- **Abstentions.** Every abstain condition, and the refusal of claim and lines in the input.
- **Routing.** Reentrancy goes to registry 2. Access-control, unchecked-call and arithmetic get the frozen author's output byte for byte. The frozen `anchorsOf` leaves reentrancy leads unrunnable, while `anchorsOf2` anchors them and leaves every other anchor identical.
- **Derivation.** The derivation table, and the frozen templates going through the frozen `derive`.
- **Real forge run.** This runs only where the verified tools image and the sandbox exist. It uses SmartBugs-curated `reentrancy-simple` from the library store, anchored at `Reentrance.withdrawBalance` (N-11 label). Its N-13 twins RE-GUARD and RE-TRANSFER are regenerated by `scripts/calibration/mutate.ts` and equal the `fixed_sha256` in `eval/brief/N-13/controls.json`.
  - vulnerable → supports (loss): re-entered, extra value.
  - RE-GUARD → weakens `mechanism_rejected_by_contract`: the inner call reverted.
  - RE-TRANSFER → weakens `mechanism_rejected_by_contract`: the attack call reverted, and C-HONEST was paid.
  - Tools were verified and the solc was 0.4.26.

**Other development runs (not in the suite; scratch script).** On `etherstore` (anchor `withdrawFunds(uint256)`) and `reentrance` (anchor `withdraw(uint256)`, credit `donate(address)`), the results were the same: vulnerable → supports (loss), and both twins → weakens `mechanism_rejected_by_contract`. These are 3 entries, picked to exercise the 3 anchor shapes. They are not a sample.

## How RP-2's `pins.md` references it
RP-2 change 6 says that B10's availability is decided at Grok's PASS. If B10 passes, `pins.md` adds one row per file:

| file | role | sha256 |
|---|---|---|
| `apps/api/src/engine/reproduction/registry-2.ts` | reentrancy template registry (B10) | final value |
| `apps/api/src/engine/reproduction/template-author-2.ts` | reentrancy template author | final value |
| `apps/api/src/engine/reproduction/derive-2.ts` | reentrancy derivation | final value |
| `apps/api/src/engine/reproduction/candidate-2.ts` | run path | final value |

`pins.md` also records the following:
- `REGISTRY_2_SHA256` and `preregistrationDigest2()`;
- the commit;
- the 8 frozen-file hashes above, unchanged;
- the decision line: "B10: available" or "B10: not available for the whole run".

Each RP-2 attempt records whether it used `T-RE-CALLBACK@1`, and its `author.registry_sha256` and `author.preregistration_digest`. If B10 is not passed by then, the template is not available for the whole run.

## Open questions for Grok
1. **`vm.warp`.** It is a new cheatcode beside the frozen allow-list, used once with a fixed timestamp. Without it, every `now >= t + period` guard fails at forge's default timestamp of 1. The alternative is to drop it and accept abstentions on time-gated withdrawals such as `etherstore`.
2. **Depth.** `REENTRY_DEPTH = 2` and a strict comparison against a 3-call sequential control. Is a depth of 2 enough, or should the depth be the smallest that shows a gain?
3. **Value at stake.** The honest account's 2 ether per credit function is what a re-entry can drain. Is the `loss` tier (gain greater than own credit) the right split from `state_change`?
4. **Credit with inputs.** The argument policy extends the frozen T-UC-SEND@1 credit strategy to payable functions with inputs (the T-UC-SEND@2-candidate policy, with `uint256` set to the credit amount instead of 1). Is that acceptable inside an evidence template, or should it be a measurement-only variant first?
5. **Wider qualification.** Should a twin qualification run on all N-13 reentrancy controls (development data) come before this is pinned for RP-2, with results kept as a new file?
