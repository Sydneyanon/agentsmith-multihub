# Draft: condition-validator analysis identities

`v1_condition_validators.sql` appends the six condition validators (`condition-validator-<class>`, role `evaluator`, family
`agentsmith-solidity-parser`, method `model-condition-rules`) to the 0016 `analysis_identities` seed. The validators live in
`apps/api/src/analysis/solidity/validators/` and their identities in `apps/api/src/analysis-identity.ts` (`CONDITION_VALIDATOR_IDENTITIES`,
kept equal to this draft by a unit test; `ANALYSIS_IDENTITIES_0016` stays equal to the 0016 seed).

Without this draft, the database's `evaluation_independence` view reads every condition-validator evaluation as `unknown_family`.
That is conservative: nothing in the database counts it as independent. The finding tiers (`findings.ts`) are computed from the code
registry and already treat them as parser-family.

Status: DRAFT. Applied only to the disposable databases of `scripts/local-research-demo.ts` (always, disclosed in its output).
Promotion needs a numbered migration with these rows (and its rollback), and the unit test pointed at it.
