# SK-reentrancy-1 pre-registration (DRAFT): solidity-reentrancy engine candidate

Drafted by the Forge from P-CAP-solidity-reentrancy (extend-existing: structural, slither). Development data only.
DRAFT: nothing is frozen. The prereg freezes when the fixtures are committed, Grok has reviewed this text, and it is pushed before any number.

## Hypothesis
- M-RE-HOOK: A token operation calls a receiver hook (ERC1155 _mint/_mintBatch/safeTransferFrom, ERC721 _safeMint/safeTransferFrom, onERC721Received/onERC1155Received) on an address the caller chooses, and only afterwards writes state that ANOTHER entry point reads: a holder re-entering that entry point from the hook sees the old value (cross-function reentrancy through a token hook).

## Incumbent
- structural reentrancy detection as on this commit; it stays in use, unchanged, until a promotion (slither also claims the class; it is a third-party tool and is not extended).

## Design inputs (seen: shape the design, never grade it)
- angle-transmuter-redeemer-reentrancy: function _redeem, pragma ^0.8.19, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex missed; foundry not_applicable (engine does not apply)
- angle-transmuter-swapper-reentrancy: function _swap, pragma ^0.8.19, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex missed; foundry not_applicable (engine does not apply)
- oz-erc1155supply-reentrancy: function _mint, _mintBatch, pragma ^0.8.0, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:no_deployable_contract); foundry not_applicable (engine does not apply)
- renft-create-erc1155-reentrancy: function _rentFromZone, pragma ^0.8.20, no_capability; structural missed; slither not_analysed (abstained:compile_failed); weirdness missed; apex not_analysed (abstained:abstained_at_deployment); foundry not_applicable (engine does not apply)

## Held-out
- 0 sealed reentrancy pairs in eval/brief/Q-017/heldout-manifest.json (sha256 5ce32d40e8b8a100…, counts only): NOT MEASURABLE (a result is a hint, never a pass).

## Later mechanisms (not in this version)
- M-RE-READONLY: read-only reentrancy, a view function read mid-call by another protocol while this contract's state is stale (Grok #17.4).

## Why the engines miss it
- M-RE-HOOK: Structural's reentrancy rule needs the later write to a variable read earlier in the SAME function. In the design inputs the stale read is in another entry point (the OZ ERC1155Supply pattern: totalSupply written after the hook in _mint, read elsewhere). Fixture check: the incumbent is silent on hook-vulnerable.sol, and it does fire on a first draft where mint itself read totalSupply before the hook.

## Fixtures
| File | Mechanism | Role | Contract.function | Expect | Why |
|---|---|---|---|---|---|
| hook-vulnerable.sol | M-RE-HOOK | vulnerable | SharesVulnerable.mint | fires | _mint calls onERC1155Received on `to` before totalSupply is updated; redeem reads totalSupply |
| hook-fixed.sol | M-RE-HOOK | fixed | SharesFixed.mint | silent | totalSupply is updated before _mint |
| hook-lookalike-nohook.sol | M-RE-HOOK | look-alike | SharesNoHook.mint | silent | same order, but this _mint calls no receiver |
| hook-lookalike-locked.sol | M-RE-HOOK | look-alike | SharesLocked.mint | silent | same order, but mint and redeem hold one lock |

## Universe
- Synthetic fixtures under eval/brief/SK-reentrancy-1/fixtures (committed before the prereg freezes; sha256 in fixtures.json).
- Library set and N-13 mutation controls: stored inputs, named by sha256 in the frozen prereg.
- Sealed held-out pairs (eval/brief/Q-017/heldout-manifest.json (sha256 5ce32d40e8b8a100…, counts only)): graded once, by Grok, through Sentinel; Claude never opens them.
- The design inputs are seen: they shape the design and never grade it.

## Metrics
- F. Fixtures: for every fixture, whether the candidate raises class reentrancy at the fixture's function (fires) or raises nothing of that class anywhere in the file (silent).
- H. Unseen recall: on the sealed held-out pairs of class reentrancy (0 in the manifest), graded once by Grok and Sentinel-checked: vulnerable versions the candidate locates at the labelled function, beside the incumbent's count on the same pairs.
- P. Class precision, two sets reported separately, never pooled: (a) SmartBugs-curated vulnerable files the candidate marks with reentrancy, the share labelled reentrancy (reported only); (b) DeFiHackLabs library entries and Q-017 development pairs with a fixed version, the same share (the bound applies here).
- A. False alarms on the 132 N-13 fixed mutation controls (eval/brief/N-13/rates.json (sha256 e3294eec6f4ea27f…)): fixed versions where the candidate raises reentrancy, divided by the controls it analysed; the number it did not analyse is reported. The candidate's rate is class-specific; APEX's 6/128 = 4.7% is any-flag. Both are reported. Also the extended structural claimed-class rate on the same controls, beside the incumbent's.
- R. Design inputs: whether each design input now fires at its labelled function. Reported, never graded (they are seen).

## Pass rule
- Every `fires` fixture fires at its function; every `silent` fixture is silent. One wrong fixture fails the candidate.
- Unseen recall H: NOT MEASURABLE. The sealed set holds 0 reentrancy pairs, under N-12's minimum of 3. A result here is a hint, never a pass, and the candidate cannot pass until TSK adds held-out reentrancy pairs from projects outside the development pool.
- Class precision on set (b) at least 50% (the default bound, eval/loop/README.md). Fewer than 5 files marked in (b): not measurable, and the candidate cannot pass. Set (a) is reported only.
- False-alarm rate A no higher than APEX on the same controls (6/128 = 4.7%, the cap for a new producer), with at least 120 of 132 controls analysed.
- No regression for structural: its claimed-class false alarms on the controls stay at 3/132 = 2.3% or below (its own cap, not APEX's).
- No item any engine counted before stops counting (the scoreboard re-scored with the candidate added).

## Not in scope
- No change to any active engine, class map or capability claim
- No promotion: that needs TSK and a blind test

## Open before the freeze
- For TSK: add sealed held-out reentrancy pairs (at least 3, from projects outside the development pool) if this candidate is to be gateable.
- Slither did not compile some design inputs (compile_failed): its baseline there is unknown, not zero.
