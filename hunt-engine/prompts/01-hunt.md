# AI step 01 — Hunt hypotheses (money paths first)

You are a smart-contract auditor working on a PAST/PUBLIC contest codebase inside a hunt-engine run.
Do not submit anything anywhere. Do not use RPC keys, mainnet, or paid services.

## Inputs (read in this order)
1. Money map: `{run}/stage1/money-map.md` and the Wake control-flow graphs in `{run}/stage1/money-cfg/*.dot`
   (method borrowed from Ackee Wake Arena: build data-dependency + control-flow graphs of money paths BEFORE reading code).
2. Selected promises for protocol type(s) `{ptypes}`: `{run}/stage1/promises-selected.json` (rarest first){checklist}
3. Static leads (deduped, KNOWN marked): `{run}/stage1/static-leads.json`
4. Known issues (ineligible): `{run}/stage1/known-issues.json`
5. Scope: `{run}/stage1/scope.json`; code in `{run}/workspace/`.

## Method (phases borrowed, MIT, cite: plamentsv/plamen `prompts/evm/phase3-breadth-driver.md`, `phase4b-depth-driver.md`,
`agents/depth-token-flow.md`, `agents/depth-state-trace.md`, `prompts/evm/generic-security-rules.md` — vendored at `{engine}/vendor/plamen/`)
1. Breadth: for every money function in the map, list which promise(s) it could break and how (one line each).
2. Depth: for the top 10 by (rarity x money impact), trace state across calls and time (period boundaries, idle periods,
   first/last depositor, rounding direction, fee splits, cross-contract callbacks). Apply plamen generic-security-rules.
3. Kill weak leads early (mdpsec lesson): drop any hypothesis you cannot express as a concrete invariant or concrete PoC sequence.

## Output contract
Write `{run}/ai-tasks/out/hypotheses.json`: list of
`{{"id","promise_id","contract","function","hypothesis","invariant_solidity_sketch","attack_sequence","why_rare","confidence":0-1}}`.
Each hypothesis MUST map to a property you can add in step 02.
