# SK-signature-1 pre-registration (DRAFT): solidity-signature engine candidate

Drafted by the Forge from P-CAP-solidity-signature (new-engine). Development data only.
DRAFT: nothing is frozen. The prereg freezes when the fixtures are committed, Grok has reviewed this text, and it is pushed before any number.

## Hypothesis
- M-SIG-REPLAY: A signature authorises a state change, and the signed digest binds neither a nonce consumed on use nor the chain and the verifying contract, so the same signature works again (same chain or another).
- M-SIG-MALLEABLE: Replay protection is keyed by the signature bytes, and the recovery accepts both s and n - s (or 64- and 65-byte forms), so a second valid signature for the same digest passes the check.
- M-SIG-DEADLINE: A signed authorisation carries no deadline or expiry, so a signature never used (or held back by a relayer) stays valid indefinitely (Grok #17.4).
- M-SIG-ZERO: The ecrecover result is compared with a signer that can be address(0), without rejecting address(0): an invalid signature recovers to address(0) and passes (Grok #17.4).
- M-SIG-DOMAIN: An EIP-712 domain separator is cached at deployment and never recomputed when block.chainid changes, so after a chain fork the same signatures are valid on both chains (Grok #17.4).

## Design inputs (seen: shape the design, never grade it)
- coinbase-multiownable-remove-owner-replay: function removeOwnerAtIndex, pragma ^0.8.4, unmapped_detector_fired; structural missed; slither missed; weirdness missed; apex missed; foundry not_applicable (engine does not apply)
- oz-ecdsa-compact-malleability: function tryRecover, pragma ^0.8.0, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:no_deployable_contract); foundry not_applicable (engine does not apply)
- renft-create-rentpayload-replay: function _rentFromZone, validateOrder, pragma ^0.8.20, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:abstained_at_deployment); foundry not_applicable (engine does not apply)
- renft-signer-eip712: function _deriveHookHash, _deriveRentalOrderHash, _deriveOrderMetadataHash, _deriveRentalTypehashes, pragma ^0.8.20, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:no_deployable_contract); foundry not_applicable (engine does not apply)
- revert-lend-v3vault-permit-token: function liquidate, _deposit, _repay, pragma ^0.8.0, flagged_without_class; structural missed; slither not_analysed (abstained:compile_failed); weirdness flagged_unclassified; apex not_analysed (abstained:abstained_at_deployment); foundry not_analysed (abstained:old_solidity_not_compiled)

## Held-out
- 2 sealed signature-replay pairs in eval/brief/Q-017/heldout-manifest.json (sha256 5ce32d40e8b8a100…, counts only): NOT MEASURABLE (a result is a hint, never a pass).

## Why the engines miss it
- M-SIG-REPLAY: No engine claims the class: Structural and Slither have no signature detector, and Slither did not compile 4 of the 5 design inputs.
- M-SIG-MALLEABLE: As M-SIG-REPLAY: no engine claims the class.
- M-SIG-DEADLINE: As M-SIG-REPLAY: no engine claims the class.
- M-SIG-ZERO: As M-SIG-REPLAY: no engine claims the class.
- M-SIG-DOMAIN: As M-SIG-REPLAY: no engine claims the class.

## Fixtures
| File | Mechanism | Role | Contract.function | Expect | Why |
|---|---|---|---|---|---|
| replay-vulnerable.sol | M-SIG-REPLAY | vulnerable | VaultReplay.withdrawWithSig | fires | digest is (to, amount) only |
| replay-fixed.sol | M-SIG-REPLAY | fixed | VaultNonce.withdrawWithSig | silent | digest binds nonces[to]++, block.chainid and address(this) |
| replay-lookalike-view.sol | M-SIG-REPLAY | look-alike | SigView.isValidSignature | silent | the same recovery, in a view function that changes no state |
| malleable-vulnerable.sol | M-SIG-MALLEABLE | vulnerable | ClaimBySig.claim | fires | used[keccak256(sig)] with no upper bound on s |
| malleable-fixed.sol | M-SIG-MALLEABLE | fixed | ClaimBySigFixed.claim | silent | s is bounded to the lower half order |
| malleable-lookalike-digest.sol | M-SIG-MALLEABLE | look-alike | ClaimByDigest.claim | silent | no s bound, but replay is keyed by the digest, so a second form of the signature is refused |
| deadline-vulnerable.sol | M-SIG-DEADLINE | vulnerable | PermitNoDeadline.permit | fires | nonce, chain and contract are bound, but no deadline |
| deadline-fixed.sol | M-SIG-DEADLINE | fixed | PermitDeadline.permit | silent | deadline signed and checked |
| deadline-lookalike-window.sol | M-SIG-DEADLINE | look-alike | SignedPoll.vote | silent | no per-signature deadline, but the contract's own window (pollEnd) closes every signature |
| zero-vulnerable.sol | M-SIG-ZERO | vulnerable | PayoutZero.payout | fires | signer is unset (address(0)) until setSigner; recovered == signer |
| zero-fixed.sol | M-SIG-ZERO | fixed | PayoutZeroChecked.payout | silent | recovered != address(0) is required |
| zero-lookalike-immutable.sol | M-SIG-ZERO | look-alike | PayoutFixedSigner.payout | silent | no zero check, but the signer is immutable and never address(0) |
| domain-vulnerable.sol | M-SIG-DOMAIN | vulnerable | CachedDomain.transferWithSig | fires | immutable DOMAIN_SEPARATOR, never rebuilt |
| domain-fixed.sol | M-SIG-DOMAIN | fixed | CachedDomainChecked.transferWithSig | silent | rebuilt when block.chainid differs from the cached chain id |
| domain-lookalike-fresh.sol | M-SIG-DOMAIN | look-alike | FreshDomain.transferWithSig | silent | not cached: built from the current chain id on every call |

## Universe
- Synthetic fixtures under eval/brief/SK-signature-1/fixtures (committed before the prereg freezes; sha256 in fixtures.json).
- Library set and N-13 mutation controls: stored inputs, named by sha256 in the frozen prereg.
- Sealed held-out pairs (eval/brief/Q-017/heldout-manifest.json (sha256 5ce32d40e8b8a100…, counts only)): graded once, by Grok, through Sentinel; Claude never opens them.
- The design inputs are seen: they shape the design and never grade it.

## Metrics
- F. Fixtures: for every fixture, whether the candidate raises class signature-replay at the fixture's function (fires) or raises nothing of that class anywhere in the file (silent).
- H. Unseen recall: on the sealed held-out pairs of class signature-replay (2 in the manifest), graded once by Grok and Sentinel-checked: vulnerable versions the candidate locates at the labelled function, beside the incumbent's count on the same pairs.
- P. Class precision, two sets reported separately, never pooled: (a) SmartBugs-curated vulnerable files the candidate marks with signature-replay, the share labelled signature-replay (reported only); (b) DeFiHackLabs library entries and Q-017 development pairs with a fixed version, the same share (the bound applies here).
- A. False alarms on the 132 N-13 fixed mutation controls (eval/brief/N-13/rates.json (sha256 e3294eec6f4ea27f…)): fixed versions where the candidate raises signature-replay, divided by the controls it analysed; the number it did not analyse is reported. The candidate's rate is class-specific; APEX's 6/128 = 4.7% is any-flag. Both are reported.
- R. Design inputs: whether each design input now fires at its labelled function. Reported, never graded (they are seen).

## Pass rule
- Every `fires` fixture fires at its function; every `silent` fixture is silent. One wrong fixture fails the candidate.
- Unseen recall H: NOT MEASURABLE. The sealed set holds 2 signature-replay pairs, under N-12's minimum of 3. A result here is a hint, never a pass, and the candidate cannot pass until TSK adds held-out signature-replay pairs from projects outside the development pool.
- Class precision on set (b) at least 50% (the default bound, eval/loop/README.md). Fewer than 5 files marked in (b): not measurable, and the candidate cannot pass. Set (a) is reported only.
- False-alarm rate A no higher than APEX on the same controls (6/128 = 4.7%, the cap for a new producer), with at least 120 of 132 controls analysed.
- No item any engine counted before stops counting (the scoreboard re-scored with the candidate added).

## Not in scope
- No change to any active engine, class map or capability claim
- No promotion: that needs TSK and a blind test

## Open before the freeze
- For TSK: add sealed held-out signature-replay pairs (at least 3, from projects outside the development pool) if this candidate is to be gateable.
- Canonical class: `signature-replay`. The real-pair records say `signature`; they are read through PAIR_CLASS_ALIASES (apps/api/src/library/classes.ts).
- Slither did not compile some design inputs (compile_failed): its baseline there is unknown, not zero.
