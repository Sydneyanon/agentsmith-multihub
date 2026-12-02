# Draft: Weirdness v0 analysis identity

`w0_weirdness_identity.sql` appends `weirdness-rules` (generator, family `weirdness-anomaly`, method `comparative-anomaly-rules`)
to the 0016 `analysis_identities` seed. Without it, the database reads a Weirdness hypothesis's generator family as unknown, and
`evaluation_independence` reports `unknown_family` for every evaluation of it. That is conservative: nothing counts as independent.

Status: DRAFT. It is applied only to the disposable databases of `scripts/local-research-demo.ts --weirdness`. The TypeScript mirror
(`analysis-identity.ts`, kept equal to 0016 by a unit test) is NOT changed. The identity lives in
`apps/api/src/engine/weirdness/rules.ts` (`WEIRDNESS_IDENTITY`) and is recorded in every Weirdness step output, as reproduction did.

Promotion needs a numbered migration, the same row in `ANALYSIS_IDENTITIES`, and a substrate rule: Weirdness shares the parser
with the structural specialists and the execution validators.
