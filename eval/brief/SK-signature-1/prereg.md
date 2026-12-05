# SK-signature-1 pre-registration (DRAFT): solidity-signature engine candidate

Drafted by the Forge from P-CAP-solidity-signature (new-engine). Development data only.
DRAFT: nothing is frozen. The prereg freezes when the fixtures are committed, Grok has reviewed this text, and it is pushed before any number.

## Hypothesis
- M-SIG-REPLAY: A signature authorises a state change, and the signed digest binds neither a nonce consumed on use nor the chain and the verifying contract, so the same signature works again (same chain or another).
- M-SIG-MALLEABLE: Replay protection is keyed by the signature bytes, and the recovery accepts both s and n - s (or 64- and 65-byte forms), so a second valid signature for the same digest passes the check.

## Design inputs (seen: shape the design, never grade it)
- coinbase-multiownable-remove-owner-replay: function removeOwnerAtIndex, pragma ^0.8.4, unmapped_detector_fired; structural missed; slither missed; weirdness missed; apex missed; foundry not_applicable (engine does not apply)
- oz-ecdsa-compact-malleability: function tryRecover, pragma ^0.8.0, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:no_deployable_contract); foundry not_applicable (engine does not apply)
- renft-create-rentpayload-replay: function _rentFromZone, validateOrder, pragma ^0.8.20, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:abstained_at_deployment); foundry not_applicable (engine does not apply)
- renft-signer-eip712: function _deriveHookHash, _deriveRentalOrderHash, _deriveOrderMetadataHash, _deriveRentalTypehashes, pragma ^0.8.20, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:no_deployable_contract); foundry not_applicable (engine does not apply)
- revert-lend-v3vault-permit-token: function liquidate, _deposit, _repay, pragma ^0.8.0, flagged_without_class; structural missed; slither not_analysed (abstained:compile_failed); weirdness flagged_unclassified; apex not_analysed (abstained:abstained_at_deployment); foundry not_analysed (abstained:old_solidity_not_compiled)

## Why the engines miss it
- M-SIG-REPLAY: No engine claims the class: Structural and Slither have no signature detector, and Slither did not compile 4 of the 5 design inputs.
- M-SIG-MALLEABLE: As M-SIG-REPLAY: no engine claims the class.

## Fixtures
| File | Mechanism | Role | Contract.function | Expect | Why |
|---|---|---|---|---|---|
| replay-vulnerable.sol | M-SIG-REPLAY | vulnerable | VaultReplay.withdrawWithSig | fires | digest is (to, amount) only |
| replay-fixed.sol | M-SIG-REPLAY | fixed | VaultNonce.withdrawWithSig | silent | digest binds nonces[to]++, block.chainid and address(this) |
| replay-lookalike-view.sol | M-SIG-REPLAY | look-alike | SigView.isValidSignature | silent | the same recovery, in a view function that changes no state |
| malleable-vulnerable.sol | M-SIG-MALLEABLE | vulnerable | ClaimBySig.claim | fires | used[keccak256(sig)] with no upper bound on s |
| malleable-fixed.sol | M-SIG-MALLEABLE | fixed | ClaimBySigFixed.claim | silent | s is bounded to the lower half order |
| malleable-lookalike-digest.sol | M-SIG-MALLEABLE | look-alike | ClaimByDigest.claim | silent | no s bound, but replay is keyed by the digest, so a second form of the signature is refused |

## Universe
- Synthetic fixtures under eval/brief/SK-signature-1/fixtures (committed before the prereg freezes; sha256 in fixtures.json).
- Library set and N-13 mutation controls: stored inputs, named by sha256 in the frozen prereg.
- Real code: grading only on repositories not yet seen, or the held-out set through Grok. The design inputs are seen.

## Metrics
- F. Fixtures: for every fixture, whether the candidate raises class signature at the fixture's function (fires) or raises nothing of that class anywhere in the file (silent).
- P. Class precision: among the library vulnerable files the candidate marks with signature, the share whose library class is signature-replay. Library set: the Phase 1 scoreboard's library cells.
- A. False alarms on the 132 N-13 fixed mutation controls (eval/brief/N-13/rates.json (sha256 e3294eec6f4ea27f…)): fixed versions where the candidate raises signature, divided by those it analysed.
- R. Design inputs: whether each design input now fires at its labelled function. Reported, never graded (they are seen).

## Pass rule
- Every `fires` fixture fires at its function; every `silent` fixture is silent. One wrong fixture fails the candidate.
- Class precision P at least 50% (the default bound, eval/loop/README.md). Fewer than 5 marked files: P is reported as not measurable, and the candidate cannot pass.
- False-alarm rate A no higher than APEX on the same controls (6/128 = 4.7%): the bar Grok set for a new producer.
- No item any engine counted before stops counting (the scoreboard re-scored with the candidate added).

## Not in scope
- No change to any active engine, class map or capability claim
- No promotion: that needs TSK and a blind test
- No held-out data

## Open before the freeze
- Dev pairs label the class `signature`; the library class is `signature-replay`. Precision uses the library class.
- Slither did not compile some design inputs (compile_failed): its baseline there is unknown, not zero.
