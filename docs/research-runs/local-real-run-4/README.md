# Local real run 4: condition validators for the classes no evaluator examined (challenge coverage)

**What this is.** The same real investigation as [local-real-run-3](../local-real-run-3/README.md), with the same command and flags:
the public teaching repository `crytic/not-so-smart-contracts` at commit `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`, served by the local
GitHub stand-in, through the same API, remote worker (option D), pinned Slither 0.11.3 (tools image `/root/.cache/agentsmith-tools/image`),
execution validators, APEX shadow and stage-4 template reproduction (`--challenge-all`), under a recorded approval. What is new is the
**condition validators** (`apps/api/src/analysis/solidity/validators/`), wired into `challenge_leads`.

This is a capability check on deliberately vulnerable examples. **It is NOT a discovery**, nothing here is eligible for any bounty, and
no tier is a confirmation. Deliberately vulnerable code is expected to yield supports where the extra condition truly holds.

```
TEST_DATABASE_URL=… npx tsx scripts/local-research-demo.ts --clone <clone> --repository crytic/not-so-smart-contracts \
  --commit 020dbdbde3e0c2e8de5f3944e7455e438b0995d5 --out docs/research-runs/local-real-run-4 \
  --slither-scan --tools-root "$(scripts/tools-image.sh path)" --apex-shadow --apex-approved-by owner \
  --reproduce --challenge-all --approvals
```

**Disclosures.** As in run 3 (drafts 0009, 0010 and 0034 on the demo's disposable database only; `operator_targeted` approval named
`owner`; reproduction decision recorded as in run 3). In addition, the demo now ALWAYS applies the draft
`db/drafts/v1-condition-validators/v1_condition_validators.sql` (six `analysis_identities` rows, so the database's independence views know
the new evaluators' family) to that same disposable database (`records.json` `condition_validator_identity_draft`). Nothing was applied to
`db/migrations` or any other database. No deploy, no AI call, no paid service, no network beyond loopback. The local Postgres cluster of the
sandbox was started for this run and a disposable role was used; the demo created and dropped its own database.

## The run

| | run 3 | run 4 |
|---|---|---|
| run | `b572ec2d-…`, 33 s | `e4d5c2d2-8e92-4587-9757-54078162c20c`, succeeded in 35 s |
| stages | acquire → analyze_structure → slither_scan → challenge_leads → build_dossier → apex_shadow; reproduction round (36 claims) | the same |
| shared model | `f9a4a22d…` | `f9a4a22d…` (identical: the model is not changed; the validators only READ it, by hash, after challenge_leads re-hashed it and checked it against the sealed sources) |
| Slither raw output | `88782c75…` | `88782c75…` (identical) |
| hypotheses / investigations | 93 / 83 | 93 / 83 (identical claims; matched one to one by generator and claim text) |
| template reproduction | 36 claims: 2 supports, 1 weakens, 33 inconclusive | identical outcomes |
| dossier content hash | `ed22af48…` | `2c220089…` (changed: new evaluations and one limitation line) |
| approval / unapproved run refused | yes / yes | yes (`83b1b637-…`) / yes |

## The validators (each: `id@version`, the version carries its rule hash)

The rule hash is `sha256(common.ts text + "\n\0\n" + <rule file> text)`, pinned in `validators/index.ts` (`RULE_SHA256`) and recomputed
from the files by `validators/rule-hash.test.ts`, so a code change without a new identity fails the suite. Family
`agentsmith-solidity-parser`, method `model-condition-rules` (cross-family to Slither; same-family, corroboration only, to the structural
specialists). Each reads only the lead's location (class, contract, function, file, line; never the producer's claim, rationale or
statement pointers), the re-parsed sources and the shared model.

| id@version | rule sha256 | class | extra condition tested (beyond the detector's trigger) |
|---|---|---|---|
| `condition-validator-strict-equality@1+r01ab8ad4be3a03ab` | `01ab8ad4be3a03ab357092ffcd622f80dc0247b1e803e9f4b932ffd8f68cdc4d` | strict-equality | an operand is the contract's own ether balance, which an outsider can change without calling it (forced ether). Weakens when every equality is bool-literal / address identity / bytesN; abstains on ordered quantities |
| `condition-validator-missing-zero-check@1+r231fd52cf45f9afa` | `231fd52cf45f9afa725f4c1ba4b772dbd36baa71f7bf8ba6fb6720afc538d468` | missing-zero-check | the unchecked address reaches a privileged role (model `transfer: by-holder` or constructor-only: zero = role lost for good) or the destination of an ether transfer of funds other than the caller's own `msg.value`. Weakens on a role with an open writer (zero not lasting), a non-role non-destination variable, or a `msg.value`-only transfer |
| `condition-validator-divide-before-multiply@1+r24d49a5fa8757bfa` | `24d49a5fa8757bfaf941eb6eb14d321c7f86af3fe628db773a85d0332b1e4cf8` | divide-before-multiply | varying operands (not constants, not the round-down idiom `c*(x/c)`) and the product flows into an ether amount or a ledger/aggregate state variable (or one that is an ether amount elsewhere) |
| `condition-validator-locked-ether@1+rec3f823ab10e1042` | `ec3f823ab10e1042b4ec61534de54dab01b445be6120b2e8119ec1e4e1c16b2c` | locked-ether | a payable entry point accepts ether from ANY caller (model `caller_guarded=false`, no identity check on msg.sender in body or modifiers, value not refused), and nothing in the linearisation can send ether out |
| `condition-validator-uninitialized-state@1+r58e02e321f25abb7` | `58e02e321f25abb7f666ab90031f5f3cb68b1e504e6f7cfe5ba1d115a75384bf` | uninitialized-state | the never-written variable decides a require/if (or is an ether destination) on a path reachable from an entry point (model call edges) |
| `condition-validator-reentrancy-gas-stipend@1+r1f5ee05df737c19f` | `1f5ee05df737c19f74d2c5ed3db3700b39a3dae60280042c978822f5b5d66144` | reentrancy (besides the execution validator) | some external call on the path forwards more than the 2300-gas stipend. NEVER supports (enforced in code); weakens when every interaction is an ether send/transfer to an address (EIP-2200: a stipend frame cannot SSTORE or send value; gas-schedule assumption recorded) |

## Results: tiers, run 3 against run 4 (rule `agentsmith-finding-tier/1`, unchanged)

| | run 3 | run 4 |
|---|---|---|
| **reproduced** | 1 | 1 (unchanged) |
| **supported** | 0 | **5** |
| **inconclusive** | 62 | **64** |
| **weakened** | 2 | **13** |
| **hypothesis** | 18 | **0** |
| per hypothesis R / S / I / W / H | 2 / 1 / 70 / 2 / 18 | 2 / 6 / 72 / 13 / 0 |
| challenges applied / not applicable | 162 / 75 | 213 / 57 (cross-family applied 43 → 89) |

### Per class (Slither hypotheses; every structural hypothesis kept its tier)

| class (Slither detector) | n | run 3 | run 4 | moved |
|---|---|---|---|---|
| strict-equality (incorrect-equality) | 7 | H 7 | S 1, W 1, I 5 | H→S 1, H→W 1, H→I 5 |
| missing-zero-check | 7 | H 7 | S 1, W 3, I 3 | H→S 1, H→W 3, H→I 3 |
| divide-before-multiply | 2 | H 2 | S 1, I 1 | H→S 1, H→I 1 |
| locked-ether | 1 | H 1 | S 1 | H→S 1 |
| uninitialized-state | 1 | H 1 | S 1 | H→S 1 |
| reentrancy (all reentrancy-* detectors) | 28 | I 26, S(hyp) 1, W 1 | I 19, S(hyp) 1, W 8 | I→W 7 (all `reentrancy-unlimited-gas`) |
| access-control, selfdestruct, unchecked-call | 12 | unchanged | unchanged | — |

### Per engine

| engine | family | run 3 investigations by tier | run 4 investigations by tier | evaluations (run 4) |
|---|---|---|---|---|
| slither@0.11.3 (generator) | slither-ir | R 1, I 34, W 1, H 18 | R 1, S 5, I 36, W 12, H 0 | — |
| solidity-structural-specialists@1 (generator) | parser | R 1, I 33, W 1 | R 1, I 33, W 1 (unchanged) | — |
| condition-validator-strict-equality | parser | — | — | supports 1, weakens 1, inconclusive 5 |
| condition-validator-missing-zero-check | parser | — | — | supports 1, weakens 3, inconclusive 3 |
| condition-validator-divide-before-multiply | parser | — | — | supports 1, inconclusive 1 |
| condition-validator-locked-ether | parser | — | — | supports 1 |
| condition-validator-uninitialized-state | parser | — | — | supports 1 |
| condition-validator-reentrancy-gas-stipend | parser | — | — | weakens 8 (7 new + DosAuction.bid, already weakened), inconclusive 25 (incl. 5 on structural leads: same-family) |
| execution validators, foundry-forge | parser / evm-execution | — | — | unchanged from run 3 |
| no-independent-validator | abstention | 18 abstentions | **0** | — |

## Every new `supported` (5 investigations, all Slither-only, cross-family) with its justification

| investigation | anchor | justification (from the stored evaluation) |
|---|---|---|
| MyAdvancedToken.migrate_and_destroy, strict-equality | `forced_ether_reception/coin.sol:180` | `assert(this.balance == totalSupply)` reads the contract's own ether balance; an outsider can change it without calling the contract (selfdestruct to it), so the assert can be made to fail on every call |
| owned.transferOwnership, missing-zero-check | `forced_ether_reception/coin.sol:18` | `owner = newOwner`: owner is a privileged role (model: transfer `by-holder`; writers: constructor, transferOwnership [guarded by owner]); a zero value leaves it with no holder permanently |
| Rubixi.collectPercentOfFees, divide-before-multiply | `wrong_constructor_name/Rubixi_source_code/Rubixi.sol:95` | `collectedFees / 100 * _pcent` flows through `feesToCollect` into the ether amount of `creator.send` (line 96) and is debited from `collectedFees` (line 97), itself an ether amount at line 78 |
| RaceCondition.buy, locked-ether | `race_condition/RaceCondition.sol:32` | `buy(uint)` is payable and accepts ether from any caller (model caller_guarded=false, no identity check, value not refused); no function of RaceCondition sends ether, self-destructs, delegatecalls or uses assembly |
| MyAdvancedToken._transfer, uninitialized-state | `forced_ether_reception/coin.sol:163` | `frozenAccount` is never written; `require(!frozenAccount[_from])` therefore always sees `false`; `_transfer` is reached from the entry point `MyAdvancedToken.buy()` (also transfer/transferFrom) |

## Every new `weakened` (11 investigations, all Slither-only)

| investigation | anchor | justification |
|---|---|---|
| LedgerChannel._isContained, strict-equality | `reentrancy/SpankChain_source_code/SpankChain_Payment.sol:825` | the only equality, `cursor == _root`, compares two `bytes32` hashes: not an ordered quantity an outsider can push past the compared value |
| Unprotected.changeOwner, missing-zero-check | `unprotected_function/Unprotected.sol:21` (role at :4) | `_newOwner` goes to the role `owner`, which has an unguarded writer (`changeOwner` itself, model `[open]`): a zero value is not lasting |
| Unprotected.changeOwner_fixed, missing-zero-check | `unprotected_function/Unprotected.sol:28` (role at :4) | same role, same open writer `changeOwner`: zero can be undone by any caller |
| Rubixi.changeOwner, missing-zero-check | `wrong_constructor_name/Rubixi_source_code/Rubixi.sol:102` (role at :13) | `_owner` goes to the role `creator`, which the open function `DynamicPyramid()` (the mis-named constructor) can set again: zero is not lasting |
| Rubixi.addPayout, reentrancy | `…/Rubixi.sol:67` | the only interaction is `participants[payoutOrder].etherAddress.send(...)` (stipend; target type not declared here, and no contract of the snapshot declares a one-argument `send`) |
| Rubixi.collectAllFees, reentrancy | `…/Rubixi.sol:78` | only `creator.send(collectedFees)` (address; stipend) |
| Rubixi.collectFeesInEther, reentrancy | `…/Rubixi.sol:78, :88` | only `creator.send(...)` twice (incl. through the internal call to collectAllFees) |
| Rubixi.collectPercentOfFees, reentrancy | `…/Rubixi.sol:96` | only `creator.send(feesToCollect)` |
| KingOfTheEtherThrone.claimThrone, reentrancy | `unchecked_external_call/KotET_source_code/KingOfTheEtherThrone.sol:101, :108, :121` | only `msg.sender.send` ×2 and `currentMonarch.etherAddress.send` (stipend) |
| NEW_YEARS_GIFT.Revoce, reentrancy | `honeypots/GiftBox/GiftBox.sol:55` | only `sender.transfer(this.balance)` (`sender` declared address) |
| Reentrance.withdrawBalance_fixed_2, reentrancy | `reentrancy/Reentrancy.sol:38` | only `msg.sender.transfer(...)` |

(DosAuction.bid, already weakened in run 3 by the reentrancy validator, now also carries the stipend weakening at `denial_of_service/auction.sol:16`.)
All seven reentrancy weakenings are Slither `reentrancy-unlimited-gas` leads, whose own description is "send/transfer"; every stipend weakening
states the gas-schedule assumption (Ethereum mainnet since Istanbul).

## The 8 former `hypothesis` leads now `inconclusive` (the validator abstained, with the reason)

- 5 SpankChain strict-equality leads (`LCOpenTimeout` :418, `joinChannel` :436, `deposit` :459, `initVCstate` :625, `consensusCloseChannel` :501): each
  function also compares ordered quantities (struct-member integers, `totalEthDeposit == _balances[0] + _balances[1]`) whose manipulability the rule does not decide.
- KingOfTheEtherThrone.transferOwnership (missing-zero-check): the role `wizardAddress` is rewritten under a control the model records as `by-other-role` (its `if`-style modifier), so recoverability is not decided.
- ReentranceExploit.deposit (missing-zero-check): the stored address is an ether destination (`call.value(msg.value)`, line 15); whether a send to it can happen while zero is not decided.
- Multiplicator.multiplicate (missing-zero-check): the destination of `this.balance + msg.value`, more than the whole balance unless `msg.value` is zero; whether it can ever succeed is not decided (see the hand check).
- KingOfTheEtherThrone.claimThrone (divide-before-multiply): no multiplication of a quotient is found by this method. **Cause: the shared parser does not parse `x < 10 finney` in a condition**, so the whole `if / else if` rounding chain (lines 138-154) is unparsed. The lines are the round-down idiom `100 szabo * (x / 100 szabo)`, which this rule would WEAKEN if it could read them; the parser was not changed (it would change the shared model, out of scope).

## Hand check against the source (all 5 supports, all 11 new weakens, 2 abstentions)

| case | reading of the source | agreement |
|---|---|---|
| coin.sol:180 forced-ether equality | `migrate_and_destroy` asserts `this.balance == totalSupply`; ether forced in by selfdestruct breaks it for good: this is the file's teaching point (`forced_ether_reception`) | agree |
| coin.sol:18 transferOwnership | onlyOwner, `owner = newOwner`, no other writer: zero owner = all onlyOwner functions dead | agree |
| Rubixi.sol:95 | `collectedFees / 100 * _pcent` is sent; truncation under-collects by up to `(collectedFees % 100) * _pcent / 100` wei. Note: the remainder stays in `collectedFees` (collectable later), so the support is "precision loss on a value path", not a loss of funds | agree (with that caveat) |
| RaceCondition.sol:32 | `buy` is payable for anyone (`require(msg.value >= price)`), keeps the ether, and the contract has no send/transfer/selfdestruct | agree |
| coin.sol:163 | `frozenAccount` has no writer anywhere in coin.sol (only declared at 147, read at 163-164); the freeze checks can never fire | agree (it is a dead control, not a theft path) |
| Unprotected.sol changeOwner / changeOwner_fixed | `changeOwner` is public and unguarded, so a zero owner is repairable by anyone | agree |
| Rubixi.sol:102 | `DynamicPyramid()` is a public function (wrong constructor name) that sets `creator = msg.sender` | agree |
| Rubixi/KotET/GiftBox/Reentrancy stipend weakenings | every external interaction in those functions is `.send`/`.transfer` to an address (checked by reading each line listed) | agree |
| SpankChain:825 `_isContained` | `cursor == _root`, both `bytes32` merkle values | agree |
| KotET transferOwnership abstention | `onlywizard` is `if (msg.sender == wizardAddress) _;`; a zero wizard would in fact be permanent; the rule abstains because the model labels this control `by-other-role` | abstention is conservative (a support would have been correct) |
| Multiplicator.sol:22 | honeypot: `this.balance` already includes `msg.value`, so the branch is taken only when the prior balance is 0, and then `transfer(this.balance + msg.value)` exceeds the balance and reverts: the transfer never moves funds | **disagreement found in a first pass and fixed**: the first version of the missing-zero-check rule SUPPORTED this lead (destination of contract funds). The rule now abstains on an amount of "whole balance + more" (rule hash changed from `969bd55b…` to `231fd52c…`; this README's run is the re-run with the fixed rule). |

Agreement on the published run: 16/16 (5 supports, 11 new weakens) agree with the source (with the Rubixi caveat above); one abstention
(KotET) is more conservative than necessary.

## What this does NOT say

- `supported` means one deterministic, stated condition beyond the detector's trigger holds in the code as parsed, read with the shared
  model by hash. It is not a confirmation, not an exploit, and the evaluator is still the AgentSmith parser family (cross-family to Slither
  only). On a structural lead the same validators are same-family and count as corroboration only.
- `weakened` means the stated condition is decidably false in the code as parsed; it does not prove the code safe.
- The condition validators never write `contradicts`; the stipend validator never supports (enforced in `runConditionValidator`).

## Files

As in run 3 (`records.json`, `hypotheses.json`, `evidence.json`, `dossier.json`, `dossier.md`, `apex-shadow.json`, `reproduction.json`,
`reproduction-raw/`, `investigations.json`, `approval.json`, `screenshots/` of this run's records).
