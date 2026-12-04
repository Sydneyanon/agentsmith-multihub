# Audit part A: what AgentSmith MultiHub is trying to be

Read at `origin/main` 5397878. Paths are relative to the repository root. No sealed eval paths were opened.

**Overall intent.** A single platform for evidence-driven smart-contract bug-bounty research. It finds public bounty programmes, turns
selected ones into sealed, commit-pinned code snapshots, runs deterministic engines that raise and challenge leads, keeps every claim and
verdict append-only, and learns only from adjudicated outcomes. Humans own scope, promotion and submission (README.md;
docs/architecture.md; docs/ROADMAP.md lines 13-17). The repo is candid that the research half has barely run: "0 confirmed findings",
"Built + Tested(dev)", nothing "Proven" (docs/architecture/MASTER-ROADMAP-CONSOLIDATED-DRAFT.md §A, §A★).

## 1. The bounty side

The term "C-Bounties" does not appear anywhere in the repo. The closest match is "Bounty intelligence (Workstream A)". It collects public
programme listings from adapters (community board enabled; Sherlock and HackenProof built but owner-gated; Immunefi and Cantina blocked on
their terms; X only by pasted text). It deduplicates them by platform URL key, ranks source authority, assigns verification states
("Official · confirmed" within 48 h, "community report", "sources disagree"), records field history, and ranks with the explainable,
deterministic `bounty-rank/1`. It never invents rewards and never ranks on reward alone (docs/bounty-intelligence.md §1-3;
db/migrations/0011_bounty_intelligence.sql). It is meant to be read-only intelligence that "never investigates", calls no model and
supplies no authorisation (docs/bounty-to-hunting-integration.md). It also feeds a public `/bounties/` page and JSON feed
(docs/bounty-intelligence.md §1). It has an eligibility ladder and a programme lifecycle (`discovered → officially_verified → … →
eligible_for_research → queued_for_scan → …`) in docs/discovery-to-research-bridge.md.

## 2. From opportunity to active investigation

The intended chain is **register → verify → rank → select → acquire → map → investigate → challenge → ingest**, and every step is
persisted (docs/bounty-to-hunting-integration.md; apps/api/src/engine/loop.ts header). Acquisition turns one repository at one commit into
a sealed, hash-verified snapshot. Nothing is executed during acquisition (docs/architecture.md "Evidence acquisition").

The repo **contradicts itself** on who makes the decision. Three positions coexist:
- **Human selects.** engine/loop.ts says "a human selects (T-040)". docs/bounty-to-hunting-integration.md says scope is "verified by a
  human" and "selection … human decisions".
- **Automatic.** docs/discovery-to-research-bridge.md has `promoteEligibleProgrammes` queue runs for eligible programmes "without manual
  target feeding". Its repository monitor queues incremental rescans on new commits: "No human initiates any of it". The milestone in
  docs/autonomous-loop-status.md is a "live cycle with no human step".
- **Signed approval, then policy approval.** Migration 0034 makes a `repository_research` run unable to commit without a proposal, a
  decision and a binding to one exact commit. 0035 adds the owner's Ed25519 signature, which the remote worker verifies
  (apps/api/src/worker-remote.ts). Then 0036 (owner decision 2026-12-03, "I don't really want to approve anything") lets
  `agentsmith-autopilot/<n>` approve in place of a human, for passive stages only (structural analysis, challenge, dossier).
  apps/api/src/autopilot/autopilot.ts then pins the head commit, scores by a "most likely to have a bug" heuristic
  (autopilot/policy.ts), evaluates the policy rules, records every verdict, and executes the run in-process under an owner on/off
  switch and a daily cap.

My reading: the current intent is policy-approved autopilot for passive analysis, and human or signed approval for anything stronger. A
further inconsistency: 0034's own header says "Never in db/migrations … THROWAWAY databases only", yet the file sits in db/migrations
(added by commit 4de76c1, "WIP: promote migration 0034 … not applied to production").

## 3. The Brain

The Brain is the "evidence-driven collective research intelligence" that owns the **truth loop**:
Lead → Challenge → Reproduction → Adjudication → Experience → back to Lead. Its rule is "know whether it is right before deciding what
to do next" (docs/architecture/agentsmith-brain.md §1).

Its responsibilities:
- It holds one shared investigation state: Observation, Lead, Action, Outcome and Experience records, all append-only (§4).
- It keeps a decision ledger written *before* outcomes are known, so a prediction can never be written after the fact (§4.1;
  apps/api/src/brain/ledger.ts, draft tables in db/drafts/b2-decision-ledger).
- It applies a deterministic, versioned decision policy as the baseline (§5).
- It holds engine profiles and a router choosing engines per target, and states no reliability below SUFF-1
  (apps/api/src/brain/engines.ts).
- It detects engine weaknesses and runs an improvement agenda (docs/proposals/brain-engine-improvement-1.md §3.2).

It does not write engine code (a Claude Code builder does). It cannot promote, raise budgets, touch chains or submit
(agentsmith-brain.md §7; docs/architecture/brain-continuous-learning.md). The Brain tab exposes this as counts of stored rows
(apps/api/src/brain/brain.ts).

## 4. The five engines

The five are Structural, Slither, Weirdness, APEX and Foundry (scripts/brain-cycle-cells.test.ts asserts this exact list).
docs/proposals/brain-engine-improvement-1.md §1 describes the roles:

| Engine | Role |
|---|---|
| Structural (own parser) | raises leads for single-function classes |
| Slither | raises leads from detectors mapped to classes |
| Weirdness | raises "questions", rules W1-W5 |
| APEX | invariant explorer; shadow and measurement only, "never evidence" |
| Foundry | reproduces a lead with templates and reports supports, weakens or abstains |

How they are meant to work together:
- They read one shared protocol model (agentsmith-brain.md §3.1).
- Lead keys group their outputs into investigations.
- Independence is tracked by analysis "family". Structural and Weirdness share a parser, so their agreement "is not independent".
- The tier rule (docs/architecture/finding-tiers-standard.md) turns cross-family support into `supported`, and a passed reproduction
  into `reproduced`. Any `weakens` outranks both.
- The daily cycle must show all five per entry: `ran`, `abstained`, `not_run:<reason>` or `not_applicable`. No engine may be "omitted
  silently".

The repo does not agree on what "the engines" means:
- apps/api/src/brain/engines.ts registers **seven**: it adds `challenge` and `claude` and drops none.
- agentsmith-brain.md §3.2 lists eight components, Grok included.
- The cycle test says Foundry and APEX are `not_enabled_yet`. Yet the Loop ledger shipped on main says "Five engines ran on 466
  recovered real-world contracts" (apps/api/src/brain/loop/ledger.generated.ts).
- Whether *anything* runs in production is disputed. agentsmith-brain.md §3.2 says structural analysis and challenge run in production
  via autopilot. The engine-improvement proposal §1 says "No engine has ever run in production".

## 5. Sentinel

Sentinel is the read-only supervisor of the engines. It measures them from existing records, classifies weaknesses and causes, proposes
changes, and evaluates candidates against the frozen incumbent. The evaluation runs in disposable databases and the no-network sandbox,
on unseen data. Everything goes into a hash-chained, append-only improvement ledger. It "never promotes"
(docs/architecture/sentinel-plan.md §0, §4.1, §7.9).

What it must hold or verify independently:
- **Its own isolation.** A separate DB role that cannot insert into hypotheses, evaluations, reviews or steps. An import-boundary test.
  No hypothesis identities. A fail-closed deny-list for sealed sets.
- **The challenge system itself.** Evaluator coverage, abstentions, determinism, controls, cross-evaluator disagreement and enforcer
  health are profiled as an engine of kind `evaluator`. It reports these but does not change them (§4.6).
- **Its own accuracy.** It must beat a trivial diagnoser before its diagnoses count as "recommended". Changes to Sentinel are evaluated
  by a session that did not write them (§8).

In the Loop design, "Sentinel verification" is the stage between Test and Apply. Each experiment gets a Sentinel review, e.g. "confirmed
with limits" (apps/api/src/brain/loop/loop.ts; ledger.generated.ts). Status: the plan is "DESIGN ONLY". agentsmith-brain.md §3.1 says
"I7 prerequisites open; I8 not built". No `apps/api/src/sentinel/` exists on main.

## 6. How evidence and memory move between investigations

The design is **one memory**. Every engine and specialist reads and writes the same research store, keyed to sealed snapshots. It has
three provenance planes that never mix: generated claims, independent evidence (evaluator ≠ generator), and human adjudication
(docs/research-memory-design.md §1). Coverage, effort, misses, duplicates and outcomes are designed as shared tables. Absence is recorded,
not inferred.

The mechanisms that carry knowledge across runs:
- `leadKey` and `leadHistory` across commits, and `investigationsOfSnapshot` (docs/architecture/intelligence-model-compatibility.md).
- Repository intelligence: already-analysed commits and changed-file incremental rescans (`repo-intel.ts`, `planRepositoryResearch`, in
  docs/discovery-to-research-bridge.md).
- The autopilot score rewards novelty and open earlier leads (autopilot/policy.ts).
- `ingestInvestigation` turns results into coverage and per-lead accounts that drive the next `mapAndAssign` (engine/loop.ts).

The gaps the repo admits:
- The outcome, coverage and decision tables are still drafts (0009/0010; db/drafts).
- `knowledge_items` has no writer (agentsmith-brain.md §1.1; docs/architecture/c4-gap-reconciliation-and-experience-records.md B14).

## 7. How learning should improve future investigations

Learning is supposed to come from reviewed outcomes, never from raw model confidence. Policy changes are versioned and evaluated against
frozen baselines, then approved (docs/architecture.md "Learning loop"). Experiences are typed (false positive, miss, abstention,
stopped-not-disproven, …) and are not interchangeable labels (agentsmith-brain.md §2).

Two concrete paths are designed:
- **Library cycle** (docs/architecture/brain-continuous-learning.md). Intake of vulnerable/fixed pairs leads to every engine studying both
  versions. That produces a per-class "understanding map", which ranks proposals. Candidates are then qualified so that no regression on
  the pairs is allowed. The cycle runs as a daily, deterministic `brain:cycle`.
- **Loop** (apps/api/src/brain/loop/loop.ts). Investigate → Observe → Learn → Weaknesses → Improve → Test → Sentinel → Apply. The loop
  counts as closed only when a later investigation records that it *retrieved* an experience and that the experience changed a decision.

Promotion requires a preregistration, a blind or unseen evaluation, an independent review and the owner's approval
(agentsmith-brain.md §5). Caveat: the Loop ledger on main cites retrievals and evidence (`eval/loop/**`,
`docs/research-runs/brain-overnight-2026-12-04/**`) that are **missing from main**. They exist only on unmerged branches containing
b4d041d. So the "closed loop" claim cannot be verified from main.

## 8. Where human approval is required

- **Owner-only actions:** production changes, deploys, migrations applied to production, worker activation, new paid infrastructure,
  enabling sources, and AI spend beyond the gateway caps of US$25/month, US$1/day and US$0.50/run (docs/approval-register.md;
  agentsmith-brain.md §7).
- **Research targets:** a signed or human approval for any non-passive stage (0034/0035). The autopilot covers passive stages only, and
  starts OFF under owner control (0036).
- **Confirmed findings:** a "confirmed" finding needs a human adjudication (research-memory-design.md §2).
- **Promotion:** of any engine, policy or Sentinel candidate (sentinel-plan.md §7.9 G-SN-PROMOTE; brain-continuous-learning.md).
- **Submission:** submitting reports, contacting programmes, staking, identity checks and touching live chains are never automated
  (0036 header; docs/bounty-to-hunting-integration.md).
- **Gates:** G0-G6 are non-executable until an approved definition exists (docs/hunt-gate-execution.md).

## 9. After an investigation finishes

The intended sequence:
1. A deterministic, reproducible dossier is built from stored records (ROADMAP 5.7: "not a submission-ready report").
2. Leads are tiered at read time (finding-tiers-standard.md) and appear in the hub Review queue and Operations view
   (apps/api/src/mission/investigation.ts).
3. A person adjudicates (`hypothesis_reviews`). The CLI exists, but there is no HTTP route or hub UI yet (agentsmith-brain.md §1.1).
4. An experience record is written, and the follow-up `mapAndAssign` picks the next component, requests review, or declares the
   snapshot exhausted (engine/loop.ts).
5. The monitor rescans when new commits land.

The README's "Report Writer → Learning" tail is unimplemented: no experience store, and no report template.

## Things I believe the system intends but could not confirm from the repo

- That "C-Bounties" names the Workstream A bounty-intelligence subsystem. The label itself is absent.
- That the policy autopilot (0036), not human selection, is now the canonical opportunity-to-hunt route. Older docs were not updated.
- That any engine has actually produced evidence in production. Two documents on main disagree.
- That Foundry and APEX have run in the daily cycle, and that stored experiences changed later decisions. The evidence files are not on
  main.
- That Sentinel will be a separate process and role. Only the design exists, plus review notes cited from unmerged paths.
- That human adjudication will gain a richer vocabulary ("out of scope", "wrong severity") and a hub interface.
- That an experience or lessons store (writer for `knowledge_items`, drafts 0009/0010) will be applied, which is what makes cross-run
  learning real.
- That a report or submission workflow will exist eventually. Everything says submission stays human, and no drafting path exists.
- Note: the CLAUDE.md loaded in this session describes a different repository (ClickHouse/pump.fun "AgentSmith"). It does not describe
  this repo and was not used as evidence.
