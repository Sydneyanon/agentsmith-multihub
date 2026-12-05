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
- Real code: grading only on repositories not yet seen, or the held-out set through Grok. The design inputs are seen.

## Metrics
- F. Fixtures: for every fixture, whether the candidate raises class reentrancy at the fixture's function (fires) or raises nothing of that class anywhere in the file (silent).
- P. Class precision: among the library vulnerable files the candidate marks with reentrancy, the share whose library class is reentrancy. Library set: the Phase 1 scoreboard's library cells.
- A. False alarms on the 132 N-13 fixed mutation controls (eval/brief/N-13/rates.json (sha256 e3294eec6f4ea27f…)): fixed versions where the candidate raises reentrancy, divided by those it analysed. Also the extended structural claimed-class rate on the same controls, beside the incumbent's.
- R. Design inputs: whether each design input now fires at its labelled function. Reported, never graded (they are seen).

## Pass rule
- Every `fires` fixture fires at its function; every `silent` fixture is silent. One wrong fixture fails the candidate.
- Class precision P at least 50% (the default bound, eval/loop/README.md). Fewer than 5 marked files: P is reported as not measurable, and the candidate cannot pass.
- False-alarm rate A no higher than APEX on the same controls (6/128 = 4.7%): the bar Grok set for a new producer.
- No regression for structural: its claimed-class false alarms on the controls stay at 3/132 = 2.3% or below.
- No item any engine counted before stops counting (the scoreboard re-scored with the candidate added).

## Not in scope
- No change to any active engine, class map or capability claim
- No promotion: that needs TSK and a blind test
- No held-out data

## Open before the freeze
- Slither did not compile some design inputs (compile_failed): its baseline there is unknown, not zero.
