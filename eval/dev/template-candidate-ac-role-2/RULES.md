# Template candidate T-AC-ROLE@2: comparison rules (fixed before the run)

**Status: DEVELOPMENT MEASUREMENT of a candidate.** The candidate is not registered, is never evidence and is used by no workflow
step. The frozen templates (`registry.ts`, `template-author.ts`, `derive.ts`, byte-identical to `88031fc`) are not edited. Promotion
to evidence would need a registered version, twin qualification under the oracle proposal, an independent evaluation and the
owner's approval.

## The observed failure

Development baseline 1 (`eval/dev/engine-baseline-nssc-1`): the Foundry templates abstained on 33 of 36 attempts. Among the 17
access-control attempts, 3 abstained with "the anchor takes parameters (T-AC-ROLE@1 calls no-input anchors only)".

## The change

One thing: the anchor's call data. Arguments by a fixed policy (address = the caller; uintN, intN = 1; bool = true; bytesN = 0x01
repeated; anything else abstains). The harness is otherwise the frozen author's own output, and the outcome is the frozen derivation's,
reported as `would_be` (a measurement).

## Qualification before this run

`candidate-ac-role-2.test.ts`, real forge, self-authored twins: the vulnerable parameterised setter gives `would_be: supports
(control)`; its guarded twin gives `weakens (mechanism_rejected_by_contract)`.

## Prediction, recorded before the run

- Of the 3 "takes parameters" abstentions, at least 1 becomes a measurement (a harness is authored and run).
- Not predicted to change: the other 14 access-control attempts (the candidate answers `not_applicable` for no-input anchors and
  inherits every other frozen abstention).
- Doubt recorded now: the documented bug K5 (`Unprotected.changeOwner(address)`) may still abstain. From memory of the public source
  (not re-read for this file) its `owner` is private, so the frozen "no role getter" condition may stop it. If so, the next weakness
  is the role-getter requirement, not parameters.
- No probability is attached: nothing calibrated exists.

## The run

- Inputs: the stored access-control template attempts of `docs/research-runs/local-real-run-3` (hypothesis ids from
  `reproduction.json`, anchors from `investigations.json`), one run per distinct anchor (file, contract, function); source files
  from the public clone of `crytic/not-so-smart-contracts`, refused unless its HEAD is `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`.
- Tools: the verified local tools image (pinned solc, forge 1.5.1), offline, two identical runs per harness.
- Output: `result.json`, one row per anchor: the frozen result as stored, the candidate's status, and `would_be`.
- Scored once. `npx tsx scripts/template-candidate-ac2.ts`.

## What may be concluded

How many frozen abstentions the candidate turns into measurements on this repository, and what the frozen derivation says of them.
Nothing about correctness: no result is adjudicated, the repository was seen, and the sample is one repository.
