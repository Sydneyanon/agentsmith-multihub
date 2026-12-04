# Brain Stage 4: connected memory, learning loop, independent evaluation, offline target briefs

Status: development evidence on the Security Knowledge Library, offline. Nothing is promoted, deployed, enabled or applied to production.
Preregistration `scripts/brain-cycle/prereg/stage4-experiments-1.json` (sha256 `01c9bcb63a34…`) was pushed in commit `874cf5b` before
any grading. Graded on 2026-12-04 over the Stage 3 cycle records (records hash `9273a2cdf83e`).

## 4A Collection-only enforcement (commit `1a1d822`, also `e61941f` on a branch off `main`)

Migration `0050_research_mode.sql` adds a singleton `research_mode` (`collection_only` by default) and an append-only
`research_mode_changes` history. Research execution (`workflow_type = 'repository_research'`) is refused unless the owner switched
the mode:

| route | where it is stopped |
|---|---|
| API creates a research run | app check (`research-mode.ts`, fails closed when the table is missing) and the run guard trigger |
| worker claims a research step (new, queued before, retried, re-leased) | `WorkflowWorker.claimNext` check and the step guard trigger (fires on every transition to `running`, attempt or lease change) |
| relabelled or alternate route | triggers check the run's `workflow_type` in the database, not the caller's label |
| approval of a research run | approvals API refuses while collection-only |
| autopilot enable | autopilot routes and the `autopilot_control` guard trigger |
| a role that may write every table (Fly `writer`-like) | owner-only trigger on `research_mode` and `research_mode_changes`: cannot enable research or forge history |

Guards are `SECURITY DEFINER` with a pinned `search_path` so a restricted runtime role is checked, not refused by a permission error.
Collection (`source_monitoring`, `link_or_idea_intake`) is unaffected. Tests: unit `research-mode.test.ts`; integration
`collection-only.integration.test.ts` (API, worker, queued run, retry, alternate route, approval, safe default, fail-closed, writer
role). Full integration suite in owner and restricted mode: only the 5 (owner) and 4 (restricted) tests that also fail on `main`
987e4e2 fail. **Not applied to production**: applying 0050 is the owner's decision.

Known limit: if a database applies 0050 before 0036 exists, the autopilot trigger is not created (the runner applies migrations in
name order, so 0036 always precedes it; the app-level check remains).

## Architecture

```
Brain cycle (Stage 3, unchanged) ──> engine-results (cells, raw, brain.json)
                                          │
scripts/brain-stage4.ts ──────────────────┤
  4B memory.ts      records per (entry, version, contract, function): status, evidence, provenance; append-only ledger
                    behaviour-features/1 per vulnerable version (no identifier names) -> retrieval of similar past cases
  4C candidate-uc-send-2.ts   T-UC-SEND@2-candidate: frozen author + frozen derivation, anchor call data rewritten
  4D learning.ts    outcomes by engine, recurring weaknesses, 11-field proposals
  4E experiments4.ts (frozen graders) + sentinel4.ts (fixed checks; never promotes)
  4F plan.ts        per target: understanding, ranked hypotheses from neighbours, engine selection, uncertainty, abstentions
  4G apps/api/src/bounties/target-brief.ts   versioned briefs + "NOT AUTHORISED" plans, offline
```

The Stage 3 frozen files, the Stage 3 preregistration and `registry.ts`, `template-author.ts`, `derive.ts` (byte-identical to
`88031fc`) are unchanged; the Stage 4 frozen manifest re-hashes them.

## 4B Connected investigation memory

- One record per investigated location; id `mem:` + sha256(entry, version, contract, function), stable across runs.
- A new version is appended only when the content changes; each version chains `previous_sha256`; lines are never rewritten.
  `parseLedger` detects an edited line, a missing version, a forged confirmation and a moved id; appending onto a tampered ledger is
  refused.
- Statuses: `reproduced`, `false_positive`, `refuted` (every executed reproduction weakens), `abstained`, `inconclusive`,
  `suspected`; `confirmed` is never set by the cycle (it needs the owner's confirmation) and `real_world_confirmed` is always false.
- This cycle: 530 records (suspected 464, inconclusive 42, refuted 15, abstained 4, false positive 4, reproduced 1).
- Retrieval key: `behaviour-features/1` (function kinds, visibility, mutability, guards, writes, call kinds and their combinations,
  globals used, upgradeability, privileged-role markers). Renaming every identifier leaves it unchanged (tested). The query itself and
  near-duplicates (identical code or word Jaccard >= 0.8) are excluded.

## 4C Engine changes

| engine | change | evidence for it |
|---|---|---|
| Foundry | `T-UC-SEND@2-candidate` (measurement only, not registered): anchor arguments by a fixed policy; payable functions with covered inputs as credit functions | Stage 3: every unchecked-call anchor abstained (64 dev, 36 eval) |
| APEX | none; proposal P4-APEX-GIFT-DATA blocked on data (4 fixed versions) | Stage 3 E-C1 insufficient |
| Slither | none; proposal P4-SLITHER-CLASS-MAP-DATA blocked on data | Stage 3 E-C2 insufficient |
| Structural | none | no weakness specific enough |
| Weirdness | none; proposal P4-WEIRDNESS-ROUTING (measurement, no rule change) | 38 of 76 questions (50%) on locations no other engine raised; earlier measurement ~80% noise. Evidence does not justify a rule change |

## 4D Learning loop

`learning.ts` turns the memory and the cycle's weaknesses into proposals with all eleven fields (observed weakness, investigations
demonstrating it, component, suspected cause, improvement, expected benefit, regressions, tests, evaluation data, acceptance
criteria, Sentinel requirements). This cycle: 7 proposals; 2 built and graded (P4-FOUNDRY-UC-ARGS, P4-MEMORY-RETRIEVAL), 2 proposed
(P4-FOUNDRY-CTOR-ARGS, P4-WEIRDNESS-ROUTING), 3 blocked on data. The Brain cannot approve a proposal: every state change past
"proposed" needs a preregistration, Sentinel and the owner.

## 4E Independent evaluation (graded results, kept as they are)

| experiment | rule result | eval figures | dev figures | Sentinel |
|---|---|---|---|---|
| E-M1 behaviour retrieval | pass | 62 queries; precision@3 behaviour 0.683, words 0.656, random 0.174; hit@1 behaviour 0.677, words 0.694 | 88 queries; 0.693 / 0.670 / 0.219 | **insufficient evidence**: declared aggregate exposure (eval-half plan accuracy seen in a development run before registration) |
| E-F1 T-UC-SEND@2-candidate | pass (reach) | 36 eligible, 6 measured: 5 inconclusive (attack not executed), 1 weakens, **0 supports**; 0 fixed twins in eval | 64 eligible, 12 measured, 2 supports, 2 of 2 synthetic pairs separated, 0 fixed-twin supports | **insufficient evidence**: no independent vulnerable/fixed pair |

Reading: behaviour retrieval is far above chance and in six classes, but only level with retrieval by words, not better. The UC
candidate widens Foundry's reach on unseen code (6 measured where the baseline measured 0) without a false positive, but shows no new
detection on unseen code, and its twin discrimination rests on two synthetic development pairs. Neither is promoted.

Repeatability: graded twice from the same records (identical); the whole Stage 4 run repeated warm and cold (forge cache removed):
see the evidence folder.

## 4F Investigation plans

Per Library vulnerable version (offline), from the 5 nearest past investigations by behaviour: what the code does, up to 3 ranked
hypotheses with their neighbours' recorded outcomes, which engines can test each and why, uncertainty, and abstentions instead of a
guess. The target's own label is never read (tested). This cycle: 153 plans; abstentions: insufficient evidence 33, test template
unavailable 53, cannot deploy 2. Accuracy (measurement only): top-1 class right on dev 68/88 (decided 58/69), eval 43/65 (decided
41/51).

## 4G Bounty integration foundations (offline)

`target-brief.ts`: a versioned brief per programme with per-field provenance (source and authority, operator note, memory, or
derived): deadline, scope (assets, chains, technologies, repositories, operator scope), exclusions, known issues, deployments, rewards,
KYC and PoC requirements, prior investigations. The collection does not record deadlines, exclusions, known issues or deployments;
those fields are `not_collected` until an operator note states them. `eligible_for_live_investigation` is the literal `false`, and a
history where it is anything else is refused. `planForBrief` writes "NOT AUTHORISED", what would be required (0050 mode switch by the
owner, a 0034 approval, a pinned and verified repository, exclusions recorded, the owner's bounty authorisation), engine
applicability, gaps and abstentions. No fetch, clone, scan, queue or database write.

## PR #79 blocker (unchanged; owner decision)

`apps/api/src/brain/forge/selection.test.ts:33` forbids the first-hex-digit-of-sha256 split outside `selection.ts`; the frozen Stage 3
`experiments.ts` `half()` uses it for the Library entry split (a different split from the repository dev pool). Stage 4 reuses
`half()` without re-implementing it, so the same guard failure is carried, not added to. Options, neither taken:
- (a) narrow the guard to repository-name splits with an explicit, named exemption for `scripts/brain-cycle/experiments.ts`;
- (b) a new preregistration whose graders take the split from a shared helper (Stage 3's result stays with its own preregistration).
The original experiment and its result are preserved either way. The guard was not weakened here.

## Limits

- Same author for the candidates, graders, Sentinel checks and this report.
- The Library has no real before-and-after pairs; all fixed twins are synthetic, and none for unchecked-call is in the eval half.
- Library labels for SmartBugs-curated entries are tier T3 and unchecked; a would-be support is a measurement, never a confirmed
  vulnerability. No real-world vulnerability is claimed.
- E-M1's eval half was partly exposed in aggregate before registration (declared). A clean result needs entries added after
  registration.
- `npm test` rewrites two tracked evidence files (`at-enf/result.json`, `EX01-BASELINE-PROOF.json`), as on `main`; they were
  restored after each run and are not part of these commits.

## Needs the owner

1. Apply migration 0050 in production, and the policy for switching `research_mode` (who, when, with what record).
2. The PR #79 guard decision ((a) or (b) above).
3. Whether T-UC-SEND@2-candidate or behaviour retrieval should advance to a registered version (Sentinel: insufficient evidence for
   both; neither is promotable without independent pairs or fresh entries).
4. Operator notes for exclusions, known issues and deployments if briefs are to be used; live investigation stays disabled.
