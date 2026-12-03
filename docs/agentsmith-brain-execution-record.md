# AgentSmith Brain: execution record

The running record of the Brain programme, so work resumes without repeating what is done. `docs/ROADMAP.md` (workstream N) stays
authoritative for order and gates; this file records state and evidence. Newest entry first. Levels are reported separately:
BUILT / CONNECTED / VERIFIED (tests) / MERGED / DEPLOYED / OPERATIONAL (seen working in production) / DEMONSTRATED (measured capability).

## State on 2026-12-03

| Capability | Level reached | Evidence | What is missing |
|---|---|---|---|
| Brain tab (truth loop, five answers, trace by investigation id, history) | DEPLOYED | PR #59, image `sha256:594715df…`, live assets hash-checked | owner's check with real data on phone and desktop |
| Owner verdict and withdrawal (four verdicts) | DEPLOYED | PR #61 to #63, commit `e3d5aec`, image `sha256:c57ecf17…a200b420`, smoke 41/41, live route answers 401 unauthenticated | no verdict has been recorded in production yet |
| Truth loop end to end, one investigation id | VERIFIED locally | `docs/research-runs/truth-loop-known-answer-1`, `truth-loop-known-answer.integration.test.ts` | production has no tool host: reproduction executes nothing there |
| Reproduction without draft tables | VERIFIED locally | same test asserts `research_effort`, `research_decisions`, `hypothesis_outcomes` are absent | excluded from the production build; needs an isolated runner (owner gate) |
| Full verdict vocabulary (seven) and linked experience records | BUILT as a draft, VERIFIED on throwaway databases | `db/drafts/b1-brain-verdicts`, `brain.integration.test.ts` | production migration (owner gate) |
| Foundry tools | VERIFIED locally | `deploy/tools/tools.lock.json`, verified image under `~/.cache/agentsmith-tools/image` (forge 1.5.1) | no container image for a runner; not in the production image by design |
| Decisions of an investigation in the lead trace (target decision with policy rules and score, engines run and not run, reproduction decision) | DEPLOYED | PR #63, `investigationDecisions`, tests against a policy-approved run | predictions before acting are not recorded (decision ledger) |
| Decision ledger (observed, believed, predicted, options, expectations before; result, cost, graded prediction, adjudicated outcome after) | BUILT as a draft, VERIFIED on throwaway databases | `db/drafts/b2-decision-ledger`, `apps/api/src/brain/ledger.ts`, `decision-ledger.integration.test.ts` (8 tests incl. adversarial) | production migration (owner gate); until then production records nothing in it |
| Reproduction decision rule `brain-reproduction-rule/1` (selects leads with an evidence template that challenge did not refute; skips the rest with reasons; predicts, then is graded) | VERIFIED locally | `engine/reproduction/decide.ts` | local only: no runner in production |
| Per-engine development baseline 1 (structural, Slither, validators, Foundry templates on stored real-code records) | VERIFIED as development evidence only | `eval/dev/engine-baseline-nssc-1` (rules at `c892717` before the result at `c77db88`); re-scoring check in tests | not held out, tuned, eight items, no adjudication: no reliability claim. Independent measurement is heldout5 (owner decisions O1 to O8) |
| Engine profiles (declared / measured / development / production kept apart; per engine and class; reliability only under SUFF-1) | DEPLOYED (PR #65, `a3bcdaf`) | `apps/api/src/brain/engines.ts`, `engines.test.ts`, truth-loop integration test | every engine-and-class cell reads NOT MEASURED: production holds no adjudicated outcome |
| Engine routing rule `brain-engine-router/1` (fixed rules R1 to R6; cannot add a stage outside the approval; every skip has a rule and reason; written to the ledger by the autopilot) | BUILT, VERIFIED locally | same files; `decision-ledger.integration.test.ts` | whether its choices beat running everything is NOT MEASURED; in production it selects what already ran (structural, challenge) because no other engine is installed there |
| Cross-engine comparison (same function flagged by engines of different or the same analysis family) | BUILT, VERIFIED locally | `crossEngine` in `brain/engines.ts` | production has one producer, so it can only report single-engine leads |
| The Brain's own hypotheses, rule H1 (`brain-hypotheses/1`): an open function writes the variable another function's access check reads | DEPLOYED (PR #67, `053d00b`, image `sha256:399f64a7…b8ba7911`, smoke 41/41, API and autopilot, live script hash-identical to the tested build) | `apps/api/src/brain/hypothesize.ts`, 4 unit tests, known-answer integration | the owner's look at the tab with real data; H1 always overlaps the structural engine on its first function, so it cannot be an engine-independent question |
| Hypothesis to prediction to experiment to grade, through the decision ledger | VERIFIED locally on a SYNTHETIC case (self-authored contracts, draft ledger b2, real forge) | `brain/experiment.ts`, `engine/reproduction/brain-two-call.ts` (measurement only, not shipped), `brain-hypothesis-experiment.integration.test.ts`: GateOpen supported (prediction held), GateLeave not supported (prediction did not hold), corrected twin not unlocked | not real code, not blind, not adjudicated; production has no ledger tables and no tool host |
| Engine selection for a Brain hypothesis (`brain-hypothesis-router/1`, rules Q1 to Q4; same-family engines never count as an independent check) | BUILT, VERIFIED locally | `routeForHypothesis`, same integration test | Slither and Foundry are not installed in production, so there it selects nothing |
| Brain questions against engine leads, by function (overlap, Brain-only, engine-only, tested, supported, not supported; false positives and misses NOT MEASURED) | BUILT, VERIFIED locally | `compareWithEngines`, `experiment.test.ts` | adjudicated outcomes: none |
| State conditions, schema 2 (`agentsmith-shared-protocol-model/2`, builder `state-conditions/1`): every non-caller condition of an entry point (pause, initialisation, deadline, time, payment, input, accounting, per-account, state, unresolved) with source lines and an epistemic label, and the writers of each condition variable with whether a caller check guards them | BUILT, VERIFIED locally (branch `feat/world-model-v2`) | `analysis/solidity/state-conditions.ts`, `state-conditions.test.ts`, `brain-state-hypothesis.integration.test.ts` (schema 1 hash rebuilt and unchanged) | a separate document that names schema 1 by hash; schema 1, its hash and readers are unchanged. Runs analysed earlier report "before schema 2". Two defects measured on real code (below) |
| Rule H2 (`brain-hypotheses-state/1`): a function anyone can call writes a variable another function's state condition reads | BUILT, VERIFIED locally; measured once on real code as development evidence | `brain/hypothesize-state.ts`; `eval/dev/brain-h2-nssc-1` (rules `2c4a059` before result `904d5ba`) | on NSSC: 83 questions, 69 overlap an engine lead, 14 Brain-only; 0 supported. Independence NOT established. Defects: a modifier gate through a call is read as "no caller check"; role lookup ignores inheritance |
| State-sequence experiment (`X-STATE-SEQUENCE@1-experiment`; measurement only, never evidence, not shipped) | VERIFIED locally on SYNTHETIC fixtures (real forge) | `engine/reproduction/brain-state-sequence.ts`, fixtures `testing/brain/state/` | on real code 59 of 60 abstained (library linking 50, compiler coverage 3, fallback writer 3, constructor arguments 2, `bytes` argument 1) |
| Learning | none | Brain reports `improvements_measured: 0` | outcome labels, a baseline, a promotion record |

## Owner gates open

0. (Resolved 2026-12-03: the owner switched the session to Opus 5.5.)
1. Apply the b1 draft (full verdicts, experience records) and the b2 draft (decision ledger) as numbered production migrations.
2. An isolated reproduction runner (new infrastructure) and its tools image.
2a. Held-out evaluation decisions O1 to O8 (`eval/heldout5/PREREGISTRATION-PROPOSED.md`): without them no engine reliability figure can exist.
2b. A reproduction oracle for access-control that needs no ABI-readable role (oracle proposal OD-1): the measured limit of template reproduction on old contracts.
2c. (Addressed 2026-12-03 on the owner's instruction: schema 2 is a separate document that extends schema 1 by hash; schema 1
   and its hashes are unchanged, so the weirdness preregistration's schema `/1` still names the same thing.)
2d. OD-1 decisions OD-1a to OD-1d (`docs/proposals/od-1-access-control-oracle.md`): no oracle changes until decided.
3. Cap rerun: the daily cap frees about 04:27 UTC on 2026-12-04; the autopilot refuses the already-analysed commit, so a rerun needs
   a new Cap commit or a one-off targeted approval.

## Next, in order (mandate section 14)

1. Engine baselines: the engine evidence registry (`apps/api/src/engine-evaluation`) already holds what is measured; a new real-code
   measurement is an experiment and needs its preregistration first (heldout5 plan), not an improvised run.
2. Decision ledger records before outcomes (prediction, considered, selected, skipped, expected and actual cost).
3. Knowledge Library source audit; Sentinel only after its I4 to I7 prerequisites.

## Log

- 2026-12-03: PR #73 merged (`7b0f391`): Knowledge Library phase 1 with the development pool and LOOP-3 selection checks. Verify: all
  stages pass (1,941 unit; integration 665 normal and 665 restricted). The first full run failed only because the container restarted
  and stopped local Postgres; the rerun found one real test bug (KISO-1 planted its canary table as the restricted role), fixed in
  `c03317d`. Image `sha256:606f4383…f0b2a7da` smoke 41/41, deployed to the API (started) and autopilot (stopped) machines; collector
  and bounty-enrich untouched; `/health/live` 200, `/v1/brain`, `/v1/brain/forge` and `/v1/brain/library` 401 unauthenticated.
  Daily cycle verified by firing the scheduled task twice: it runs on main, builds and verifies the tools image from the lock, runs
  Slither and the structural engine on all 1,072 entries, is deterministic (same records hash on repeated runs, `0612c4c270f8`), marks
  no proposal ready, and correctly refuses to keep study records produced without Slither. NOT working yet: it cannot push its state
  branch (403: the scheduled task's sessions have no repository attached and no add_repo tool). Owner action: attach the repository
  with push access to the scheduled task.
- 2026-12-03: compilers (`docs/proposals/tools-compilers-1.md`, owner approval): solc 0.8.33 and 0.4.11 pinned on
  `feat/tools-compilers-1`; local image rebuilt and verified; the old image kept aside. 0.8.33 unblocks tare's S5; 0.4.11 does not
  compile `WalletLibrary.sol`; library study byte-identical. Agave stays excluded (owner).
- 2026-12-03: development pool amendment S1-1 (owner approval, `eval/dev-pool/AMENDMENT-S1-1.md`, pinned): a closed list of three
  administrative records may name a candidate if they carry none of its code. Examination 3 of `sherlock-audit/2026-07-tare`
  (selection /2): S1 to S6 pass, **S7 fails** (5 of 32 in-scope files do not compile under the Slither runner: the project builds
  with `via_ir = true`, which the runner does not pass; root-relative `lib/` imports are not on its compile path). Not selected; LOOP-3
  not started. A first rerun failed S1 because a new unit test named the candidate; the test was changed, not the rule.
- 2026-12-03: Code4rena terms: NOT verified (code4rena.com is outside the environment's network; findings and contest repositories
  sampled carry no licence). Import stays on hold.
- 2026-12-03: PR #70 merged (`aee07de`). Verify on `0ea59b8` 6 of 6 with one listed type-check exception (the frozen runner,
  checked under `tsconfig.frozen-runners.json` without `noUncheckedIndexedAccess`). GitHub CI shows three failures that end two
  seconds after starting with no output, the same as on `953179b` (Actions does not run on this account); they were read after the
  merge, not before, which was a process slip. Image `sha256:61930ec2…8edce0c6` smoke 41/41, deployed to the API (started) and
  autopilot (stopped) machines; collector and bounty-enrich untouched; `/health/live` 200, `/v1/brain` 401, live `view-brain.js`
  hash-identical to the tested build. Production now stores a schema 2 blob (builder state-conditions/1) per analysed run.
- 2026-12-03: schema 2 state conditions, rule H2 and the state-sequence experiment built (`0ac7d3e`). Synthetic: H2 overlapped the
  structural engine's writer lead in 3 of 4 questions; the only Brain-only question was a by-design `start()`. Real code
  (`eval/dev/brain-h2-nssc-1`, preregistered at `2c4a059`): all four predictions held, the demonstration rule was **not met**
  (0 supported of 60 run). H2 is not changed or rerun on that repository. OD-1 investigated as a separate proposal: the primary
  oracle O-PRIV-B@1 needs no getter; the getter is T-AC-ROLE@1's applicability gate, and K5 also needs probes with arguments.
  Known type-check exception: the frozen runner `scripts/brain-h2-nssc.ts` fails `noUncheckedIndexedAccess`; kept byte-identical and
  checked under `tsconfig.frozen-runners.json` with that one flag off. Verification passes with this exception, not without it.
- 2026-12-03: PR #68 merged (`953179b`), full verify 6 of 6 (1773 unit; 653 integration, twice), image `sha256:3f041d75…a047ed1b`
  smoke 41/41, deployed to the API and autopilot machines, verified live (`/health/live` 200, `/v1/brain` 401 unauthenticated,
  `view-brain.js` hash-identical to the tested build). The two-call experiment runner is not in the image. In production the new
  code is DEPLOYED and INACTIVE for predictions: no ledger tables, no tool host.
- 2026-12-03: PR #67 merged (`053d00b`), image `sha256:399f64a7…b8ba7911` smoke 41/41, deployed to the API and autopilot machines
  (collector and bounty-enrich untouched), verified live. Full verify: one 5 s timeout under load in `scripts/next-release.test.ts`,
  which passes alone; the unit suite passed whole on rerun (1769).
- 2026-12-03: first Brain hypothesis taken through prediction, experiment and grade, on SYNTHETIC self-authored contracts with the
  draft ledger. Expectations were written in the test before its first run and all three held: GateOpen supported, GateLeave not
  supported (a false alarm of rule H1, caught by the experiment), the corrected twin not unlocked. Finding: the structural engine
  raises the first function of every H1 pair (an open write to an authority variable), identically for the true and the false case;
  the Brain adds the second step and the test that separates them. So this is NOT an engine-independent discovery. Limiting factor:
  the model records only caller-side checks (owner gate 2c). Nothing was learned: no policy changed.
- 2026-12-03: the Brain's own hypotheses, first rule (`brain-hypotheses/1`, H1: a function anyone can call writes the variable an
  access check reads). Read from the stored shared protocol model, computed on read, never stored as leads, no number invented.
  BUILT and tested (4 unit, 1 web, known-answer integration). Development observation on the eight NSSC key files, prediction made
  before running: the key function named for K5 to K8, nothing on K1 to K4. Observed: K5 and K8 named; K6 (no authority role
  derived for WalletLibrary) and K7 (Rubixi's owner check does not revert) not; two unpredicted questions on SpankChain. Prediction
  FAILED (2 of 4). The rule is not changed. Session model verified by `get_session`: Fable 5.2, not the instructed Opus 5.5.
- 2026-12-03: first Brain-directed engine improvement attempt, from the baseline's weakest link. Candidate template T-AC-ROLE@2
  (parameterised anchors; new files only, the three preregistered files untouched; measurement only) passed twin qualification on
  real forge, then was compared once under rules and a prediction committed first. **The prediction failed: 0 of 4 abstentions
  became measurements.** Cause: the frozen author names only the first failing condition; behind "takes parameters" sat "no role
  getter" (including documented bug K5). The binding limit is the oracle's need for an ABI-readable role, which is an owner decision
  (oracle proposal OD-1). The candidate is kept, not promoted and not iterated on that repository. `eval/dev/template-candidate-ac-role-2`.

- 2026-12-03: PR #65 merged (`a3bcdaf`), full verify PASS (6 checks), image `sha256:72736e4e…c7aee7` smoke 41/41, deployed to the API and
  autopilot machines, verified live. Engine profiles, router 1 and cross-engine comparison are DEPLOYED; with real data they are
  unverified by me (no operator token): the owner's check of the Brain tab's new section is the remaining step to OPERATIONAL.
- 2026-12-03: owner's master intelligence mandate received (Brain-led engine calibration as a central pillar). First increment:
  development baseline 1 scored once under rules committed first. Observations (development evidence, not capability): the
  structural analyzer flagged 7 of 8 documented bugs (tuned); Slither 3 of 8 and none the structural analyzer lacked; both missed
  The DAO's multi-step path (K3); the Foundry templates abstained on 33 of 36 attempts and reproduced none of the documented bugs;
  no documented bug has cross-family support. First measured candidate for targeted engine improvement: the template model's
  coverage (21 of 33 abstentions are `unsupported_by_model`). Engine profiles, router 1 and cross-engine comparison built on it.

- 2026-12-03: PR #64 merged (`7cdeb5a`), full verify PASS (6 checks), image `sha256:138a2b2e…bb2f1d` smoke 41/41, deployed to the API and
  autopilot machines, verified live (both machines on the image, `/health/live` 200, `view-brain.js` hash-identical to the tested build).
  The ledger code is DEPLOYED and INACTIVE: the b2 tables are not in production (owner gate).
- 2026-12-03: decision ledger built as draft b2 with writers in the autopilot (target taken or refused), the reproduction rule and
  the owner's verdict; the lead trace shows each record's BEFORE and AFTER apart. No prediction is invented: the autopilot records
  "none made" with the reason.
- 2026-12-03: PR #63 merged (`e3d5aec`), image `sha256:c57ecf17…a200b420` smoke 41/41, deployed to the API and autopilot machines and
  verified live (decisions panel served). This release-record update rides with the next verified change.
- 2026-12-03: PR #62 merged (`a8681b9`), image `sha256:40fa1f77…836830d` smoke 41/41, deployed to the API and autopilot machines and
  verified live. Lead trace now carries the investigation's recorded decisions.
- 2026-12-03: audit of main (`642f36d`), production (API and autopilot on `30aa17f`), open PRs (#3 to #20, old stacked drafts, none
  current). Verdict release deployed and verified live. Known-answer truth loop run 1: two leads, both challenged, reproduced with
  forge, confirmed through the owner route, zero learned. Reproduction's effort row made optional. b1 draft written and tested.
- 2026-12-03: The Forge (`GET /v1/brain/forge`, Brain tab panel) built on `feat/brain-forge`. It records lessons L1 to L11, loops
  LOOP-1 to LOOP-3, weaknesses, proposals, candidates and their qualification. The promotion gate requires the owner, an independent
  reviewer and a blind measurement; no promotion exists. Candidate C-H2-STATE-2 (H2/2 on state-conditions/2): qualified on synthetic
  twins (incumbent 9/11, candidate 11/11, 0 regressions); real code NOT MEASURED. Candidate C-X-STATE-SEQUENCE-2 (experiment reach
  @2: linking, constructor arguments, fallback/receive, bytes/string) merged from `feat/experiment-reach`: BUILT, 16 synthetic
  fixtures expected = observed after one recorded failed expectation and an amendment; real code NOT MEASURED; frozen reproduction
  files byte-identical to `88031fc`. Process slip L11: commit `dafc613` went in with 43 unread type errors (web test importing API
  code); fixed in the next commit.
- 2026-12-03: PR #71 merged (`263432d`). GitHub checks were read before merging (L8): all three failed within 3 s, the same as on main.
  Image `sha256:1b37199e…675a9b39f`, smoke 41/41, deployed to the API machine and the autopilot machine (autopilot left stopped);
  collector and bounty-enrich untouched. Live on hub.agentsmithdesk.xyz: `/health/live` 200; `/v1/brain` and `/v1/brain/forge` 401
  without credentials; served `view-brain.js` (`ba4f769f…`) equals the built file and contains the Forge panel. Checking the fly.dev
  hostname returns 421: the host guard allows only the custom domain, as intended. The Postgres smoke certificates were restored
  from the scratchpad copy; the recipe's restore path was wrong.
- 2026-12-03, owner decisions on the Knowledge Library:
  1. SmartBugs-curated moves into the Knowledge Library and is permanently no longer unseen evaluation material; its earlier exposure
     (Layer 1 scoring) is recorded in `eval/exposure.json`.
  2. Code4rena findings: on hold until the terms are verified. The three-way split is accepted in principle; heldout5 stays protected.
  3. No paid archive RPC for now: DeFiHackLabs is imported as vulnerable code, explanation and fix, without running historical exploits.
  4. Heldout5 amendment 2: not approved; the owner reviews the exact text first. Until then the development pool never touches the
     8-f half and lists every repository it uses in `eval/dev-pool/used.json`.
  Next build: DeFiHackLabs import, seven-part linked records, vulnerable/fixed pairs, G-KISO isolation checks, library to Forge.
  LOOP-3 stays the main priority.
- 2026-12-03: PR #72 merged (`d2d7178`, Brain tab redesign) on the owner's word. Full local verify on 9a1e11d was clean: unit 1819
  passed, integration 660 passed and restricted-role 660 passed. Image `sha256:7f6b4ce0…d969fcf09`, smoke 41/41, deployed to the API
  machine and the autopilot machine (autopilot left stopped); collector and bounty-enrich untouched. Live on hub.agentsmithdesk.xyz:
  `/health/live` 200, `/v1/brain` and `/v1/brain/forge` 401; served `view-brain.js` (`9c81751d…`) and `brain-hero.js` (`26f5c6ae…`)
  equal the built files.
- 2026-12-03: daily learning cycle scheduled (owner: "YES, daily"), 19:23 UTC, a fresh session each run. It stops at once until
  `brain:cycle` is on main, and when nothing is new. It never merges, deploys, promotes, touches production or calls the AI API.
