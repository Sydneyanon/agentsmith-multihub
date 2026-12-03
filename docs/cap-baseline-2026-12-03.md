# Cap: pipeline quality baseline (2026-12-03)

Owner decision (2026-12-03): record the first production Cap run as a measurable baseline, fix the sources of noise it exposed, and
prove the fix on Cap before any Deep investigation.

Target: Sherlock bug bounty 114 (Cap), `cap-labs-dev/cap-contracts` @ `695c8280b410bce1b43c9254cb214be30fe51dde`.

## Baseline: production run `95ecd807` (autopilot policy agentsmith-autopilot/1, image 35ba346)

| Measure | Value |
|---|---|
| Leads stored | 13 |
| Leads targeting non-production files (tests, mocks, archives) | 12 |
| Leads targeting production code | 1 (`TokenHolderFactory.newTokenHolder`, reentrancy): refuted by the challenge stage |
| Validated vulnerabilities | 0 |
| Stages run | structural analysis, challenge, dossier (no Slither, no dependencies, no APEX, no AI) |

The same autopilot pass also used 2 of the day's 5 run slots on repositories with no contract source:
`flyingtulipdotcom/security` (3 files: README, KNOWN_ISSUES.md, .gitignore) and `1inch/1inch-audits` (160 PDF audit reports).

## Fixes

1. **Production-code lead targets** (`apps/api/src/analysis/target-eligibility.ts`). A lead whose target is in a test, mock, script,
   fixture, fuzz/formal harness or archived file (or a `.t.sol`, `.s.sol`, `Mock*.sol` file) is not stored, for the structural
   specialists and for Slither. Every file is still acquired and still analysed as context (protocol model, shared model, call graph);
   the step output counts what was excluded, by reason (`non_production_leads_excluded`).
2. **Repository eligibility before a run slot** (policy agentsmith-autopilot/2, rule `deployable_contract_source`). The autopilot
   reads the pinned commit's file list and refuses, with the reason recorded in `research_policy_verdicts`, a repository with no
   production Solidity source (audit reports only, no contract source, or only tests and scripts). No approval or run is created and
   no daily slot is used.

Regression tests: Cap's 13 original lead targets (12 excluded, the production one kept); every Cap production contract stays eligible;
the two rejected mappings' real file lists are refused; a pipeline test shows the same pattern kept in production code and excluded,
by reason, in four non-production files while all five contracts are still modelled.

## After the fix

| Measure | Local, same commit and code (2026-12-03) | Production rerun |
|---|---|---|
| Leads stored | 1 | pending (scheduled when the daily cap allows) |
| Eligible (production-code) leads | 1 | pending |
| Non-production leads stored | 0 (12 excluded as context) | pending |
| Contracts / functions analysed | 349 / 1,901 (unchanged) | pending |
| Survive independent challenge | 0 (the reentrancy lead is refuted, as before) | pending |
| Validated vulnerabilities | 0 | pending |
