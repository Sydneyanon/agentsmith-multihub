# Per-engine development baseline 1: rules (fixed before scoring)

**Status: DEVELOPMENT EVIDENCE.** This is not a held-out evaluation and not a capability claim. It does not replace, amend or
anticipate `eval/heldout5/PREREGISTRATION-PROPOSED.md`, which stays the plan for independent measurement and waits on owner
decisions O1 to O8. No sealed material is read. Nothing here is a discovery.

## Why it exists

The Brain needs a first, honest picture of what each engine did on real public code, per class, before it routes work between
them. The only real-code records with every engine's raw output are already in the repository; this scores them once, by rule.

## Inputs (stored records only; no engine is re-run, no AI call, no network)

- `docs/research-runs/local-real-run-3/investigations.json`, `hypotheses.json`, `reproduction.json`, `records.json`: one run on
  `crytic/not-so-smart-contracts` @ `020dbdb` (structural analyzer, Slither 0.11.3, execution validators, Foundry templates).
  The result records each file's sha256.
- `key.json` in this folder: the eight documented in-scope bugs, copied from the table committed in
  `eval/real-runs/not-so-smart-contracts/README.md`. No item is added or removed.

## Exposure (stated before scoring)

- `eval/exposure.json` records the structural analyzer, Slither and the template reproducer as **seen** on this repository.
  `eval/real-runs/not-so-smart-contracts/README.md` also says general analyzer fixes were informed by it, so the structural
  figures are treated here as **tuned**, the weakest kind of evidence.
- Slither and the Foundry templates: **seen** (register); the repository is public and well known.
- The author of these rules had already read the run's README (structural: 7 of 8 flagged) and the run's totals by engine, class
  and outcome (93 leads; 36 template attempts: 2 supports, 1 weakens, 33 abstained). The per-item results for Slither, the
  validators and Foundry had not been computed when this file was committed.

## Matching (mechanical)

An investigation's anchor is `(file, contract, function, class)`. A producer "has a lead on" an investigation when one of the
investigation's member hypotheses names that producer as its generator.

- **Location match:** same file, contract and function as the key item, any class.
- **Strict match:** a location match whose anchor class is in the item's `accepted_classes`.
- Nothing else matches. A lead on a neighbouring function of the documented path is listed as `near`, never counted.

## What is reported

Producers (structural, Slither), each alone:
- leads and investigations, by class; key items matched (location and strict) and missed; key items only this producer matched;
- leads on no key item. These are **not adjudicated**: they are not counted as false positives, and precision is NOT MEASURED.

Producers together (the union), next to the stronger single producer. Descriptive only: with eight items, tuned, it supports no
claim that a combination is better.

Executors (execution validators, Foundry templates), on the leads they were given:
- attempts, supports, weakens, abstentions (Foundry: by recorded code; validators: including classes with no validator);
- key items with at least one supporting result. Support is not correctness: the validators share the structural analyzer's
  parser family, and no result here is adjudicated by a person.

Time per step as recorded. AI cost: none (the run made no AI call).

## Not reported, and why

- Precision, false-discovery proportion: no adjudication of off-key leads exists.
- Strict recall as defined by the Sentinel plan: that metric is for held-out sets only; this set is not held out.
- APEX (measurement only, never evidence), Weirdness and the Claude specialists: no comparable records in this run.
- Any reliability score: eight items, one repository, one cluster.

## Change control

The scorer is `apps/api/src/engine-evaluation/dev-baseline.ts`. The result (`result.json`) is written once by
`npm run engine:dev-baseline`. A change to these rules or to the key after the result exists is a new baseline in a new folder.
