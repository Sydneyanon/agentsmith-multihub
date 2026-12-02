# AI agent audit: every model-backed research component, one row each (2026-12-02)

- **Status:** audit only. Written on branch `docs/ai-agent-audit` from `origin/main` at `4f87925`. No application code, frozen engine,
  benchmark material (`eval/`, preregistrations, earlier evidence records) or the E-ALLOW enforcer was changed. No model or API was
  called (cost US$0), no database was touched, no integration test was run.
- **Builds on, does not repeat:** `docs/architecture/engine-capability-audit-2026-12.md` (conventional engines E1–E8; its E9 row,
  "Attended Claude specialists", line 67, is split here into one row per role). Also `docs/specialist-research.md` (the T-203 record),
  `docs/architecture/engine-inventory-and-coordination.md` §1.10, `docs/architecture/grok-lessons-proposal.md`,
  `docs/architecture/sentinel-plan.md`, `docs/architecture/phase-5-8-benchmark-plan.md`, `docs/ROADMAP.md` §2E.
- **Labels.** **VERIFIED** = read in this repository at the cited path, line, commit or record. **UNVERIFIED** = claimed somewhere but
  not checkable from this repository (private case repository, production database, outside systems). **DESIGN** = described in a
  document, no code.
- **Unit tests run for this audit** (no `TEST_DATABASE_URL`): `analysis-identity`, `eval/integrity/integrity`, `council/rules`,
  `council/council-scope`, `scripts/council`, `apps/web/test/council`, `ai-budget`, `ai-budget-gateway`, `eval/bench/bench`, `docs-canonical`:
  10 files, 151 tests, all passed.
- **Independence of this audit.** The T-203 commits (`4835cdb`, `d3039d1`, `aede1cc`, `50585dc`) carry the same `Claude-Session`
  trailer as this audit and the trailer "Claude Opus 5.5". This audit is therefore **not independent** of the author of the attended
  specialists or of their records. It is the same model family and the same session lineage. Treat its judgements on those records as
  self-review. The cited facts can be checked by anyone.
- **Out of scope by owner decision:** the separate Hunt pipeline (`huntd`) (`ROADMAP.md:135`). The Grok bounty pipeline described in a
  private handover (`grok-lessons-proposal.md:5–8`) is not in this repository either. Neither is investigated here.

---

## 0. Summary

1. **AgentSmith itself calls no model.**
   - No `ModelAdapter` implementation exists outside tests: the interface is at `apps/api/src/ai-budget-gateway.ts:25`, and the only
     `gateway.execute` call sites are `eval/bench/adjudicate.ts:96` and the gateway integration test.
   - The reviewed price catalog (`db/migrations/0004_reviewed_model_price_catalog.sql`) ships empty (`docs/apex-status-audit.md:30`).
   - So `model_usage_events` holds no research spend. Every model contribution on record is one of two kinds:
     - **attended**: a Claude Code sub-agent run by a named operator, subscription use, imported through the CLI;
     - **external**: a Council participant, or Grok on the owner's own account outside this repository.
2. **Claude: 9 declared attended roles**, plus one undeclared orchestrator.
   - The 9 roles are in `engine/capabilities.ts:87–132`: 6 producers or mappers, 1 test author, 2 reviewers. The orchestrator is the
     attended session that writes fixtures and answer keys, de-duplicates claims, adjudicates and imports.
   - **The code path is real and tested on throwaway databases only.** Three things stop it running on a production database:
     - it needs draft 0010, the only place `attended_model` exists (`db/drafts/a29-engine-loop/0010_engine_loop.sql:134–139`);
     - it needs `ENGINE_LOOP_ENABLED`;
     - it needs an operator with `AGENTSMITH_ATTENDED_OPERATOR` set.
   - **No attended role has ever been run through the engine on real code.** The runs in this repository are the synthetic probe and
     the dev corpus (2026-11-27). The real-code runs (E4/E5, the blind accounting case) are in a private repository: **UNVERIFIED** here.
3. **Grok: no Grok research agent exists in this repository**, in code or in any run record. Grok appears in four places:
   - as a **Council participant** (talk only; it posts through a token or an owner relay);
   - as a **design** for a cross-family reviewer and discovery source (`grok-lessons-proposal.md` R7, §4.8–4.9; nothing built:
     `external_model` and `grok-scout` occur in no `.ts` or `.sql` file);
   - as a **benchmark-author candidate** (Amendment 4 feasibility gate: the owner ran 3 fresh Grok sessions outside the repository;
     nothing was returned to it);
   - as the **subject of the blind Grok rediscovery benchmark** (ROADMAP §2E, T-100/T-101). This is a benchmark for AgentSmith, not a
     Grok agent. It is **not started**, and its reference finding is not confirmed by the owner.
4. **Evaluation readiness:**
   - Only `claude-hunter@1` has a scored, label-blind result (dev corpus, 17/2/0/12, `eval/results/dev-dual-reading.md`).
   - Every other role has one synthetic, same-family run with no repeat.
   - No role has a repeatability measurement, a cross-family adjudication or a real-code baseline.
   - The US$25/month gateway cannot pay for one specialist run as measured (about 80–186k tokens). The tier-3 per-call cap is US$0.10
     (`ai-budget.ts:7–10`).
   - Attended runs at US$0 API cost are therefore the only feasible evaluation route today, and they cost operator time.

---

## 1. The matrix (one row per agent, role or model-backed component)

The ten columns, in this order: (1) in code? (2) integrated where, by which switch, on by default? (3) executed successfully? (4) inputs
(5) outputs and how recorded (6) unique findings (7) evidence shared with others (8) weaknesses observed (9) tests (10) not implemented.
Abbreviations: **SR** = `docs/specialist-research.md`; **probe** = `eval/dev/specialist-probe/`; **cap** =
`apps/api/src/engine/capabilities.ts`; **att** = `apps/api/src/engine/attended.ts`; **loop** = `apps/api/src/engine/loop.ts`;
**IT-att** = `apps/api/src/integration/engine-attended.integration.test.ts` (throwaway DB; not run here).

### 1.1 Claude attended roles (declared capabilities)

| # | role (pinned version) | (1) code | (2) integrated | (3) executed | (4) inputs | (5) outputs / record | (6) unique findings | (7) shares | (8) weaknesses | (9) tests | (10) missing |
|---|---|---|---|---|---|---|---|---|---|---|---|
| C1 | `claude-scoping` mapper `1+prompt-6fc79e7e4102` | yes, cap:88–92 | `specialist_review`; goes first on an unmapped snapshot (loop:230–231); its ranks feed `specialist-surface` priority (loop:263–267); attended only, off without operator | probe 2026-11-27, 80k tokens, 91 s (`probe/outputs/effort.jsonl` l.1); 5/6 seeded issues (SR:39–46) | exported sealed snapshot (att:116–133) | `scope.attack_surface` in step output (att:188); optional claims as `hypotheses` (generator `attended_model`) | none: every seeded issue it found was found by ≥3 others (SR:41–46) | ranks steer target order | ranking is model judgement (cap:91) | IT-att:103–130 replays its recorded output | never on real code in repo; ranking never scored |
| C2 | `claude-accounting` producer `1+prompt-f05125732e85` | cap:93–97 | `specialist_review`, value = pending × relevance(`ledger_vars`) ÷ 10 (loop:224–235) | probe 83k / 136 s, 5/6 (missed S6, SR:46); blind real case 168k / 7.9 min (SR:74–83, **UNVERIFIED**, private record 14) | snapshot + target components | claims anchored to spans; family `claude-accounting-<class>` (att:165–172) | real case: rediscovered a verified mechanism the deterministic analyzer missed (**UNVERIFIED**) | its claims go to challenger and `compare` | **missed S6** after "examining and clearing" it (SR:46); training-exposure risk on public code (SR:82) | IT-att:132–160, :173–183 | real-code run inside the engine; no repeat runs |
| C3 | `claude-path` producer `2+prompt-a3ad47d033b4` (APEX precursor) | cap:98–102 | as C2, relevance `external_calls` | v1 **stopped by safety classifier**, no output, 81k tokens (`effort.jsonl` l.3, l.6); v2 80k / 94 s, 5/6; real code 186k / 7 min, 8 claims, 23/23 citations real (SR:196, **UNVERIFIED**) | snapshot | claims + dependency map (`paths.json` `dependencies`) | real code: one claim independent of accounting (**UNVERIFIED**) | – | classifier stop is a recorded failure mode (cap:83); **missed the known real-case mechanism** although in class (SR:196) | IT-att (replay) | APEX itself is not this; no unattended path |
| C4 | `claude-assumptions` producer `1+prompt-721ffc1778d4` (Weirdness precursor) | cap:103–107 | as C2, `external_calls`+`ledger_vars` | probe 83k / 128 s, 6/6 (SR:41–46) | snapshot | claims + `assumptions`, `oddities` (not imported: no schema field) | only producer to get 6/6 on the probe, tied with scoping | oddities not consumed by Weirdness (DESIGN, SR:162–163) | "many low-severity notes" (cap:106) | IT-att (replay) | oddities → Weirdness link not built |
| C5 | `claude-liveness` producer `1+prompt-7a23f5134942` | cap:108–111 | as C2, `loops_or_lists` | probe 80k / 97 s; 2/2 in-class (S5, S6), S2 consequence only (SR:41–46) | snapshot | claims + `cleared` list | none unique | – | one class by design (cap:110) | IT-att (replay) | – |
| C6 | `claude-hunter` producer `1+prompt-50e1c4688005` | cap:112–116 | as C2, `unguarded_writes`, `entry_points` | dev corpus, blind to labels, 78k / 101 s (`round2/effort.jsonl` l.2); **17/2/0/12** original reading (`eval/results/dev-dual-reading.md`) | `eval/dev/contracts` copy only (`eval/exposure.json` entry `claude-hunter@1`) | `round2/devhunt.json` (`verdicts`, not `findings`: **never imported** through `importSpecialist`; IT-att imports it as "abstained", IT-att:145) | **2 label errors** shown by executed tests (`Config.transferOwner`, `Misc.initOnce`; `eval/adjudications/dev-access-control.json`, pending A41) + unlabelled `Misc.setImpl` (SR:189) | proposed adjudications | 1 false positive (`Misc.eoaGate`); adjudicator is the same family (`eval/adjudications/README.md` row 3) | `eval/integrity/integrity.test.ts` scores both readings (passes) | A41 sign-off; no run on any held-out or real corpus |
| C7 | `claude-reproducer` test_author `1+prompt-7d007f7e5661` | cap:117–121 (**active**; SR:212 still says "prepared", stale) | `specialist_reproduce` appended by the loop for challenger-supported claims when forge is available (loop:346–363); never a claim's producer (loop:356) | probe round 2: 4/4 seeded issues demonstrated with balance assertions, 89k / 244 s (SR:193; `probe/reproduction-tests/`); re-run by the session, all pass | claims + spans, snapshot, pinned forge/solc (att:78–89) | `test/*.t.sol` via `import-test`; evidence only when `foundry-forge` runs them (SR:219–235) | none beyond the seeded set | its tests become `foundry-forge` evaluations (cross-family `evm-execution`) | "a test it writes may be wrong" (cap:120); one session only | `engine-reproduction.integration.test.ts` (stand-in forge in CI, l.18–19) | no verified forge in any environment (`engine-capability-audit` E4); never on real code in repo |
| C8 | `claude-challenger` reviewer `1+prompt-1495b486b0a8` | cap:127–131 | `specialist_challenge`, created automatically in `follow_up` decisions for every unreviewed attended claim (loop:322–323, 365–370); `reviewers(env)[0]`, so always this role | probe: 16 claims, 15 supports / 1 rejects (`probe/outputs/challenge.json`); 7 Foundry tests re-run, pass (SR:63–68); real code: upheld 3 with corrections, **caught a fabricated citation** (SR:195, **UNVERIFIED**) | claim text + span locations; producer id regex-stripped, rationale withheld (att:104–108) | `hypothesis_reviews` row, mode `blinded_independent_assessment`, `reviewer_kind=attended_model`, model `anthropic/claude-code-subagent` + prompt version (att:211–216); never an evaluation (draft 0010 guard; IT-att:162–171) | rejected C08 with a counter-test (SR:65) | a `supports` review routes a claim to reproduction or human review (loop:199–207, 271–281) | **same model as producers** (cap:130); blinding hides identity only, not family | IT-att:132–171 | **0 reviews in any run record** (`sentinel-plan.md:151`); not invoked in rehearsal 1 (`fc4166f`, `docs/research-runs/rehearsal-1/README.md:130`) |
| C9 | `claude-prior-art` reviewer `1+prompt-2ce7178d8408` | cap:122–126, **status `prepared`** | never assignable (cap:178; IT-att:37) | round 2: 16 claims vs a local 12-entry corpus, 10/10 duplicates, 1 false duplicate (C13), 5/6 non-duplicates kept; own summary miscounted (SR:194; `round2/prior-score.json`) | claims + prior-art records | per claim duplicate/related/novel (`round2/prior.json`); no import path records it | none | – | miscount of its own totals (SR:194) | none in code (no importer) | `external_references` exists only in draft 0009 (`db/drafts/t144-research-memory/0009_research_memory.sql:11`); A40 |

### 1.2 Other Claude, GPT and gateway components

| # | component | (1) code | (2) integrated | (3) executed | (4) inputs | (5) outputs | (6) unique | (7) shares | (8) weaknesses | (9) tests | (10) missing |
|---|---|---|---|---|---|---|---|---|---|---|---|
| C10 | **Attended orchestrator**: the Claude Code session that runs the specialists (Opus 5.5 by commit trailer) | no declaration; it acts through the CLI (`engine/cli.ts:223–227`) | `brief` → `export-snapshot` → sub-agent → `import-*` (att:15–25) | T-203 rounds 1–2, 2026-11-27 (`4835cdb`, `d3039d1`, `aede1cc`) | everything: fixture, key, outputs | fixture **and** answer key (`probe/answer-key.json` `author`), de-duplicated challenge input, adjudication proposals | – | – | **wrote the fixture, the key and the adjudications in the same family as the specialists** (`eval/exposure.json` entry `claude-accounting@1`; SR:90–95) | – | no role identity in `analysis_identities`; sub-agent model id never recorded |
| C11 | **Benchmark AI adjudicator** (`eval/bench/adjudicate.ts`, prompt `benchmark-adjudication/1`) | yes, l.1–24, prompt l.61 | `eval/bench/run.ts --adjudicate` only; routed `independent_challenge` → tier 3 (l.23–24) | **never with a model**: recorded `mode: unavailable, spentUsd: 0` (`eval/results/benchmark-b-v3-structural.json` `ai`) | finding + model-facing view (comments blanked, names neutralised, `eval/bench/model-view.ts`) | verdict real/not_real/uncertain beside the deterministic result, never edits labels | – | – | – | `eval/bench/bench.test.ts` (view, 16 pass); `adjudicate.integration.test.ts` (not run) | adapter, price, A31 |
| C12 | **Unattended model producer/reviewer** (`generator_kind='model'`, `MODEL_ROUTING` tasks) | schema and gateway only (`ai-budget.ts:20–43`; `research-state.ts:48`, `:449`) | none | never | – | – | – | – | per-call cap below one specialist run (§4.2) | gateway unit tests (4+7 pass) | adapter, price catalog, A31 (`docs/approval-register.md:45`) |
| C13 | **Council Claude responder** (`scripts/council.ts`, `docs/council/CLAUDE-RESPONDER.md`) | yes | Council only (talk only, `council/rules.ts:10`); no route into research tables (`council-scope.test.ts`) | Council deployed 2026-11-29 (`a75bcc4`, migration 0049); tokens issued or posts made: **UNVERIFIED** (production DB not read); the handover issued none (`docs/handover-council-deploy.md:28`) | thread text | `council_messages` with hash chain | none recorded | – | – | rules 21, scope 22, CLI 6, web 12 (pass) | scheduled responder not set up |
| C14 | **Council GPT participant** | participant `gpt` (`council/rules.ts:10`) | relay or token | **UNVERIFIED** | thread | message | – | – | – | as C13 | – |

### 1.3 Grok

| # | component | (1) code | (2) integrated | (3) executed | (4)–(5) inputs / outputs | (6) unique | (7) shares | (8) weaknesses | (9) tests | (10) missing |
|---|---|---|---|---|---|---|---|---|---|---|
| G1 | **Grok research agents / Grok bounty pipeline** | **not in this repository** (private handover on a separate machine, `grok-lessons-proposal.md:5–8`) | none | outside the repository; **UNVERIFIED** | – | – | – | the proposal reports its gates "checked that evidence files existed" and passed a severity claim that did not hold (`grok-lessons-proposal.md:26–27`, generic, **UNVERIFIED**) | – | everything; owner rule: "Grok is not integrated as a runtime" (l.11) |
| G2 | **Grok Council participant** | participant `grok`; owner relay "Copy for Grok" (`apps/web/src/view-council.ts:215–237`); token API (`docs/council/GROK-API.md`) | Council only, talk only | **UNVERIFIED** (no record in the repository) | thread text → message | – | – | – | `council.integration.test.ts` (not run), unit as C13 | – |
| G3 | **Grok as cross-family challenger / hypothesis source / `grok-scout`** (R7, GL-12, GL-13) | **DESIGN** only: no `external_model` or `grok-scout` in any `.ts`/`.sql` | – | never | packet → `hypothesis_reviews` (`external_model`) (l.383) | – | – | – | – | all; decisions D-13…D-19 (l.875–881) |
| G4 | **Grok as benchmark author** (USX Amendment 4) | none | none | owner ran 3 fresh Grok sessions on 2026-11-30; "all three `wrote`"; nothing returned to the repository (`AMENDMENT-4-PROPOSAL-authoring-approach.md:79–83`) | – | – | – | refusal risk at full-set scale (l.107–108) | – | isolation rebuild, xAI account, cost approval (l.85–89) |
| G5 | **Blind Grok rediscovery benchmark** (a benchmark for AgentSmith, not a Grok agent) | none | Phase 5.8 (`ROADMAP.md:81–84`) | **not started** (`ROADMAP.md:224`) | reference finding (owner) → sealed | – | – | the reference is unconfirmed; Alchemix V3 is a candidate only (`ROADMAP.md:82`) | – | T-100 reference (`docs/backlog.md:359–368`), T-101 protocol (l.370–379) |

### 1.4 Process-side model roles (not research components; listed for independence accounting)

| role | record | family | note |
|---|---|---|---|
| Four fresh-context Claude PR reviewers | `docs/independent-review-2026-11-25.md:3` | Claude | independent of context, not of the model's blind spots |
| Fable 5.2 preregistration reviewer | `docs/research-runs/usx-vertical-slice/REVIEW-1-independent.md:3` | Claude (Fable) | read-only, 4 critical findings |
| Held-out corpus authors (heldout 1–4) | `eval/results/README.md:3, 23, 40` | "a separate agent", same family | labels unverified except reentrancy |
| USX sealed-set author on the isolated VM | `G-ISO-RESULTS-bench-author-1.md:12`; `PREREGISTRATION.md:1011` | Claude Opus 5.5 | authoring paused (G-SEAL) |
| Independent reentrancy assessor | `eval/adjudications/heldout3-reentrancy-independent-assessment.md` | not stated: **UNVERIFIED** | sign-off pending |

---

## 2. Per-agent detail

### 2.1 Common mechanics of all nine attended roles (VERIFIED)
- **Prompt.** A specialist is a general-purpose Claude Code sub-agent given one `method` string (cap:88–131). Every method ends with
  the same `RULES` (cap:86). They allow reading the exported snapshot only: no network, no installs, audit-report form, no exploit
  steps.
- **Version.** `pinnedVersion` = declared version + first 12 hex of the method's SHA-256 (cap:201–204). The current pins are in the
  matrix. The method strings have not changed since they were introduced (`git log -p` on cap: one `+method:` per role, from `4835cdb`
  and `d3039d1`).
- **The prompt used in the 2026-11-27 runs is not recorded.** The probe outputs carry no prompt hash, so it cannot be checked whether
  the experiments used exactly the pinned methods: **UNVERIFIED**.
- **Model id.** The record holds `model_provider='anthropic'`, `model_name='claude-code-subagent'` and the prompt version (att:216).
  No concrete model id or version is recorded for any sub-agent run. The orchestrating session's commits say "Claude Opus 5.5".
- **Runtime gate.** Roles are available only with `AGENTSMITH_ATTENDED_OPERATOR` (cap:80, 185–186). Workers never claim
  `specialist_review` (`worker-runtime.ts:1037`; IT-att:33–34).
- **Storage gate.** The import needs draft 0010's `attended_model` kind (`0010_engine_loop.sql:130–147`). The research-decision
  tables of the loop are also draft-only (`db/drafts/a29-engine-loop/README.md`). **The whole attended path runs only on throwaway
  databases with drafts applied.** `analysis_identities` (migration 0016:24–29) already lists the 6 producer and mapper ids as family
  `claude-model`.
- **Import controls** (att:136–194):
  - schema validation;
  - one import per step;
  - findings outside the target contracts are rejected (l.155);
  - unknown classes are rejected;
  - **a finding with no location that resolves in the sealed snapshot is rejected and counted, never stored** (l.162);
  - a stored claim with some fabricated locations keeps a `Rejected locations` count in its rationale (l.168, IT-att:117–119);
  - every claim says "A model claim: not evidence" and requires an independent executed check and human adjudication (l.169–170).
- **Coverage weakness (found in this audit).** When a specialist lists no examined classes, `classesExamined` defaults to **all its
  declared classes** minus those it says it skipped (att:180). Silence is then recorded as "examined" coverage. That inflates
  `research_coverage` and creates false "examined, not found" candidate misses in `compare` (`engine/compare.ts:4–9`).
- **Cost recording.** Effort is operator-reported tokens and duration in the step output (att:189) and in `research_effort`. Nothing
  goes to `model_usage_events`, because attended use is subscription, not API. Measured effort per run, from the effort logs:
  - synthetic: 77–94k tokens, 31–166 s;
  - real code: 106–186k tokens, 3–8 min.
- **Selection.** Selection is deterministic: value = pending classes × relevance ÷ cost units, with a mapper first (loop:219–235).
  Track records are shown but `usedInSelection: false` until 5 human outcomes and an evaluated policy (loop:244–257). No role has any
  human outcome.

### 2.2 Do the roles demonstrably provide different capabilities?
**Not shown.**
- On the probe, 5 of 6 producers found 5–6 of 6 seeded issues. SR:91–93 says: "On textbook bugs, specialisation barely mattered: most
  specialists found most issues, and the narrow ones missed out-of-class issues by design."
- `compare` (`engine/compare.ts`) is implemented. Its only recorded output is the IT-att assertion that `ShareVault.withdraw` is found
  by ≥2 capabilities (IT-att:173–183). No compare result is stored as a record.
- The only difference observed between methods on real code is E5. The path specialist missed the known mechanism, and the
  accounting specialist found it (SR:196). That is one run each, private, **UNVERIFIED**.
- All roles share one model, so their agreement is not independent corroboration (SR:94–95; cap:83).

### 2.3 Recorded failure instances (VERIFIED unless marked)

| failure | role | record |
|---|---|---|
| safety-classifier stop, no output (attack-sequence wording) | `claude-path` v1 | `effort.jsonl` l.3, l.6; SR:70–72 |
| in-class miss after "examined and cleared" | `claude-accounting` (S6) | SR:46 |
| decoy overstated (view-only list as high-severity liveness) | one producer, not named | SR:53–55 |
| claim refuted by the challenger with a counter-test (C08) | a producer (`challenge-provenance.json` C08 → accounting) | SR:65 |
| false positive against a correct label | `claude-hunter` (`Misc.eoaGate`) | `dev-dual-reading.md` |
| self-miscount of its own totals | `claude-prior-art` | SR:194 |
| fabricated line citations | a real-code producer | SR:195, SR:205 (**UNVERIFIED**, private) |
| in-class miss of a known real mechanism | `claude-path` | SR:196 (**UNVERIFIED**) |

No prompt-sensitivity study and no repeat run of any role exist. Nondeterminism is unmeasured (`sentinel-plan.md:115, 598`).

### 2.4 Grok: what exists, what was run, by whom
- **No Grok research agent was ever run by this repository.** No code path invokes Grok. `grep -ri grok` over `.ts`/`.sql` hits only:
  - the Council: `council/*`, `view-council.ts`, migration 0049, its tests, `scripts/hub-demo.ts`;
  - `apps/web/src/vocab.ts` and the styles.
- **The Grok bounty pipeline is outside this repository and was not inspected.** It is the "external bounty pipeline" of the
  proposal, on a separate machine. The proposal does not say whether it is the out-of-scope Hunt engine: **UNVERIFIED**.
- **The blind Grok rediscovery benchmark** (`ROADMAP.md:81–84`; T-100, T-101):
  - AgentSmith tries, blind, to rediscover a vulnerability Grok previously found through an Immunefi opportunity.
  - The reference stays sealed until AgentSmith's hypotheses and evidence are sealed.
  - Scored on root cause, impact, reproducibility, evidence quality, time and cost.
  - Framed as "a known-positive capability benchmark, not proof of novel discovery".
  - **Status: not started.** The reference finding, repository and commit are unconfirmed (owner action T-100). No sealed reference
    exists. The knowledge-library plan reserves a `grok-rediscovery-reference` id
    (`security-knowledge-library-audit-and-plan.md:461`).
- **The only Grok executions on record** are the owner's three Amendment-4 feasibility sessions (benchmark authoring, outside the
  repository, no artefact kept). Council use is **UNVERIFIED**.

---

## 3. Independence controls (VERIFIED)

| control | where | effect | limit |
|---|---|---|---|
| producer ≠ reviewer | draft 0010 trigger (`0010_engine_loop.sql:147`); IT-att:166 | a specialist cannot review its own claim | different Claude roles may review each other: same family |
| models never write evaluations | 0007 `actor_kind` check; IT-att:167 | challenger verdicts are reviews, never evidence | – |
| blinding of the challenger | att:104–108, `reviewer_saw` flags | no producer id or rationale shown | family is obvious; the orchestrator that builds the challenge input saw everything (C10) |
| family-based independence | `analysis-identity.ts:18, 24`; 0016 | `claude-model` claims evaluated by `foundry-forge` count as cross-family | reviewers and the test author have no identity row; a same-family `supports` review still routes claims to reproduction or a human (loop:199–207, 277) |
| "confirmed" needs technical evidence and a human | `recordHumanOutcome`; IT-att:162–171 | no specialist or pair of specialists can confirm | – |
| label disputes need an independent human | `eval/integrity/` (T-205); `eval/adjudications/README.md` | hunter overturns stay "provisional, not adopted" | A41 unassigned |
| model-facing view for benchmark-b | `eval/bench/model-view.ts` | strips answer-revealing comments and names | never used with a model |
| cross-family (Grok) review | DESIGN only (`grok-lessons-proposal.md` §4.9, D-13) | – | not built |

---

## 4. Evaluation readiness

### 4.1 Per component

| component | ground truth available | blinding | cost per run | repeatability | ready? |
|---|---|---|---|---|---|
| C6 `claude-hunter` | dev corpus labels (tuned for structural, blind for hunter; 2 disputed); benchmark-b (8 classes, needs the model view); heldout1–4 are spent for structural but **not for the hunter**: no hunter entry in `eval/exposure.json` | label-blind proven once | ~80k tokens attended (US$0 API) | unmeasured; needs ≥3 runs per corpus | **closest**: needs A41 for the disputed labels, an exposure entry per corpus, a fixed run protocol |
| C1–C5 producers | probe key (same-family authored, textbook); benchmark-b (accounting, oracle, logic classes) | key withheld; author same family | 80–186k tokens | unmeasured | partial: benchmark-b through `model-view.ts` is the only blind, non-self-authored set in their classes |
| C7 reproducer | probe criteria (`repro-criteria.json`) | n/a | ~90k tokens + forge | unmeasured | blocked on a verified forge (A39) |
| C8 challenger | probe: 1 known-wrong claim of 16; dev hunter disagreements (3) | identity-blinded | ~95–107k tokens | unmeasured | weak: needs a seeded set of wrong claims (decoys plus known false claims) to measure rejection rate |
| C9 prior-art | 12-entry local corpus + key | key fixed before run | ~77k tokens | unmeasured | blocked: no importer, no `external_references` (draft 0009), A40 for external sources |
| C11 bench adjudicator | benchmark-b labels | model view | single call, tier 3 (US$0.10 cap) | unmeasured | blocked: adapter, price, A31 |
| G1–G4 Grok | none in repository | – | owner's xAI billing | – | not evaluable here |
| G5 rediscovery | reference unconfirmed | protocol unwritten (T-101) | – | – | blocked on owner (T-100) |

### 4.2 Budget fact
- Caps: US$0.10 per tier-3 call, US$1/day, US$5/month for tier 3, US$0.50 per workflow (`ai-budget.ts:1–17`).
  `independent_challenge` and `hard_vulnerability_analysis` route to tier 3 (l.40, 42).
- Prices: Opus 5.5 is US$4 / US$20 per Mtok; Sonnet 5.5 is US$2 / US$10 (`docs/claude-runtime-options.md:18–22`).
- So a **single 80k-token specialist reading costs about US$0.30 (Sonnet, all input) to US$0.50+ (Opus)**. The gateway refuses it at
  the per-call cap, and also at the per-workflow cap. This agrees with `engine-inventory-and-coordination.md:449–452`.
- A31 as drafted covers "Sonnet 5.5 single bounded calls", not sub-agents (`approval-register.md:45`).
- **Consequence:** no specialist as designed can be evaluated unattended within the budget. Unattended evaluation needs narrow,
  per-claim calls, which is a different method and needs its own evaluation. Attended evaluation costs US$0 API but needs an operator.
  At 80–186k tokens per run it uses subscription windows, so a 3-repeat × 7-role × 30-entry study is about 10–20M tokens of attended
  use.

### 4.3 Collective comparisons: what is feasible with what exists

| comparison | feasible now? | what exists | what is missing |
|---|---|---|---|
| Claude roles combined vs each alone | **mechanically yes** (`compare --snapshot`, coverage, `research_effort`) | IT-att replays the probe | a non-self-authored corpus, repeats, a stored compare record; on the probe the answer is already "no material difference" (SR:91–93) |
| conventional + Claude | partly | probe table: Slither 0/6, P1–P3 1/6, specialists 5–6/6 (SR:48–51); dev: structural 17/0/0/14 (tuned), Slither 10/2/7/12, hunter 17/2/0/12 | the 5.8 plan has **no Claude arm** (`phase-5-8-benchmark-plan.md` §3 lists only conventional engines); T-204 (`docs/backlog.md:1187`) is the vehicle and needs T-180, A39, A40, A41 |
| conventional + Grok | **no** | – | no Grok component in the repository; D-18 says "not now", needs a preregistration amendment (`grok-lessons-proposal.md:880`) |
| full system (conventional + Claude + challenger + reproducer + human) | no | the loop is tested end to end on the probe (IT-att) | draft 0010 on a real DB, a verified forge (A39), A40 targets, a human adjudicator (A41), 0 real-code outcomes to date |

---

## 5. Gaps, ranked by value for finding real bugs

1. **No attended role has run through the engine on real code** (A40). The only real-code evidence is private and unverifiable here.
   - It is the strongest signal on record: accounting rediscovered a verified mechanism the analyzer missed.
   - One recorded, in-engine run of `claude-accounting` and `claude-path` on a public, non-reserved target would give the first
     checkable real-code record. Use the template: snapshot, import, challenge, compare.
2. **No verified forge, so model claims never become evidence** (A39; `engine-capability-audit` E4).
   - The reproducer → `foundry-forge` path is the only cross-family check of a Claude claim.
   - Without it every model claim stops at a same-family review.
3. **Add `claude-hunter` and `claude-accounting` as T-204 arms on a blind set.**
   - Their classes (accounting, oracle, logic) are where every conventional engine scores 0 (benchmark-b v3: recall 0 on 8 classes).
   - Get the A41 sign-off first, so that a label error is not scored as a false positive.
   - Run benchmark-b through `model-view.ts`, then heldout5.
4. **Cross-family challenge.** Only DESIGN exists (Grok as a review, D-13). A same-family challenger cannot detect shared blind spots.
   - Cheapest route: the owner-relayed packet → `external_model` review (GL-12).
   - It needs the `external_model` kind in draft 0010 and per-case approval.
5. **Coverage inflation on silent output** (att:180): record "abstained" when a specialist lists no examined classes. This is a code
   change, outside this audit.
6. **Record per-run provenance:**
   - the actual sub-agent model id;
   - the hash of the prompt actually sent;
   - the export manifest hash.
   Without them repeatability and prompt-sensitivity cannot be measured (§2.1).
7. **Measure nondeterminism:** ≥3 repeats per role on the same snapshot before any comparison claim.
8. **Challenger rejection rate:** a seeded set of known-false claims. Today there is 1 rejection of 16, and 15 supports on a
   same-family textbook fixture.
9. **Prior-art reviewer:** an importer and the `external_references` table (draft 0009). It is accurate on its local corpus, but has
   no path into memory.
10. **Grok rediscovery benchmark:** owner confirmation (T-100), then the protocol (T-101). It is a known-positive check, low value for
    new bugs, but the only Grok comparison the roadmap commits to.
11. **Doc drift:** SR:212 says `claude-reproducer` is "prepared", but it is `active` (cap:117). `engine-inventory` §1.10 lists 9 roles
    correctly.

## 6. Not verifiable from this repository (UNVERIFIED)
- The private case records 14 and 15:
  - blind accounting rediscovery;
  - challenger catching fabricated citations;
  - path specialist, 8 claims.
- Which concrete model ran each sub-agent.
- Whether the 2026-11-27 prompts equal the pinned methods.
- Council token issuance and any Claude, Grok or GPT posts in production.
- What the Grok pipeline ran and found, and whether it is part of Hunt.
- The identity of the heldout3 independent reentrancy assessor.
