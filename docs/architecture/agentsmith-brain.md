# AgentSmith Brain: architecture

**Status:** architecture and interfaces **approved by the owner (2026-12-03)**. Learned models: **not authorised** until evidence exists.
This document describes a system that is mostly **not built**. Each part says what exists in code today, verified on 2026-12-03 at
`main` (PR #58) plus the Brain tab branch. The decision itself is recorded in `../agentsmith-brain-decision-record.md`.

AgentSmith Brain is an evidence-driven collective research intelligence. It is not artificial general intelligence and is never
described as such.

**Governing principle (owner, 2026-12-03):** *build the ability to know whether it is right before building the ability to decide
what to do next.*

---

## 1. The truth loop comes first

```
LEAD  ->  CHALLENGE  ->  REPRODUCTION  ->  ADJUDICATION  ->  EXPERIENCE
  ^                                                              |
  +------------------- learned feedback (does not exist) --------+
```

The bottleneck is ground truth, not architecture. AgentSmith has **no production vulnerability finding supported by a
human-adjudicated outcome**. Until one auditable path runs from suspicion to verdict, nothing downstream can be measured and nothing
can be learned. The first milestone is therefore **one working, auditable path from a lead to an independently supported verdict**,
with the decision ledger (section 4) recording decisions as they are made.

### 1.1 The five stages, and what exists

| Stage | What it records | Exists today (verified in code) | Missing |
|---|---|---|---|
| **1. Lead** | the claim, the code it cites, who produced it and with which version, its class | `hypotheses`, `hypothesis_evidence`, `evidence_spans` (0007, applied); written in production by `analyze_structure`. Leads in tests, mocks, scripts and archives are excluded before storage (PR #57) | expected impact and stated confidence are not fields of a lead |
| **2. Challenge** | an attempt to disprove the lead: outcome, rationale, evaluator and version | `hypothesis_evaluations` (0007), written in production by `challenge_leads` (deterministic execution validators); a model can never write an evaluation; self-evaluation is refused (0016) | a blinded independent review has never been recorded in production; the validators cover few classes |
| **3. Reproduction** | a Foundry test of the claim against the compiled contract, run twice, with a control | code: oracles O-PRIV-B, O-STATE, O-SILENT and templates T-AC-ROLE, T-UC-SEND (plus T-OVF-WRAP, measurement only); hardened forge config; pinned tool lock; cgroup limits. Tested with the real forge binary when `AGENTSMITH_TOOLS_ROOT` is set | **not in the production build**; no tools image (no Dockerfile); no reentrancy template; no worker operation that reports a reproduction; the path writes to `research_effort`, a draft table, so it cannot run on the production schema; the forge 1.5.1 checksum is trust-on-first-use |
| **4. Adjudication** | a person's verdict, with reasoning | `hypothesis_reviews` accepts human reviews and withdrawals; the runtime role may insert them; a CLI (`npm run loop -- adjudicate`) exists | **no HTTP route and no hub interface**; verdicts are limited to supports / rejects / needs more evidence / inconclusive; "out of scope" and "valid, wrong severity" have no place; the CLI depends on a draft table |
| **5. Experience** | a durable, linked record of the whole investigation and what was learned | nothing | **no experience store** (`knowledge_items` exists and has no writer; a test asserts that); the outcome, decision and coverage tables are drafts (0009, 0010), not applied |

**A lead is not a finding. A challenge result is not ground truth. A test that compiles is not a reproduction.** The original claim
and every later record are kept; nothing is overwritten.

### 1.2 Unresolved cases

An investigation that cannot be settled is recorded as **unresolved**, with the reason. It is never forced to true or false. A
person's open or disagreeing verdict keeps a lead unresolved whatever the tools said, unless a check refuted it.

### 1.3 Known-answer material, in four kinds

The loop is validated first on cases whose answer is already known. The four kinds are kept apart because each teaches something
different:

| Kind | What it tests |
|---|---|
| Known vulnerable examples | does the loop reach "reproduced" on a real defect (recall) |
| Known remediated examples (the fixed version of the same code) | does it stay silent once the defect is gone (false alarms on near-identical code) |
| Independently adjudicated clean controls | does it raise false alarms on safe code |
| Previously undiscovered or uncertain cases | does it say "unresolved" honestly instead of guessing |

Usable today without touching sealed material: `eval/dev/contracts`, `eval/hunting/controlled-reentrancy`, and
`apps/api/src/engine/reproduction/testing/qualification`. **Sealed and never read for tuning:** `eval/heldout`, `heldout2`,
`heldout3`, `heldout4`, `eval/benchmark-b`, and `eval/adjudications`.

---

## 2. How the Brain learns: different experiences, different lessons

These are not interchangeable training labels. Each is recorded as its own kind of experience.

| Experience | What it teaches | What it must not be confused with |
|---|---|---|
| A vulnerability discovered, reproduced and confirmed | exploit understanding; which engine and path found it | a lead that merely survived challenge |
| A false positive (a person rejected it, or a check refuted it) | precision: which patterns and engines produce noise | a stopped investigation |
| A missed vulnerability (known answer, not found) | coverage: classes, paths and structures never examined | an abstention |
| An engine abstention ("I cannot examine this") | capability and visibility gaps | a clean result |
| A failed reproduction | hypothesis quality, or a wrong test: recorded as inconclusive | a refutation |
| A decision to stop | resource allocation | a disproof: **stopped is never the same as disproven** |
| A unique discovery (found by one engine only) | that specialist's contribution | corroboration |
| A wrong prediction | calibration | bad luck |

Two learning streams stay separate: **knowledge** (what vulnerabilities look like: the Security Knowledge Library, section 6) and
**experience** (which strategies, engines and decisions work: this system's own verified outcomes).

---

## 3. One brain

One central brain; several specialist capabilities; several engines and AI specialists; one shared investigation state; one shared
experience memory; one independent truth process; one supervisor (Sentinel), which measures and recommends and changes nothing.
No model weights are merged. Nothing is retrained from scratch. A frozen baseline is never overwritten.

### 3.1 Layers, mapped to existing code

| Layer | Purpose | Existing code | Level |
|---|---|---|---|
| Shared perception | one description of the target every engine reads | `shared-model.ts` (8 of 10 sections computed: contracts, functions, state, permissions, external dependencies, upgradeability, unsupported features, open questions); `protocol-model.ts`; sealed snapshots with file hashes | built and tested; in production for the structural path. **`assets_accounting` and `invariants` are not computed**: the Brain cannot yet see where the money is |
| World model | what is believed about the target, with disagreement kept | hypotheses, evidence spans, evaluations, reviews, events (0007); lead keys and investigations (`lead-identity.ts`); dossiers | built; in production. Attack paths, preconditions and impact are not structured fields |
| Specialist intelligence | section 3.3 | deterministic precursors only | no learned model exists |
| Engines and AI specialists | section 3.2 | capability registry (`engine/capabilities.ts`), evidence registry (`engine-evaluation/`) | see 3.2 |
| Truth loop | section 1 | stages 1 and 2 | stages 3 to 5 not operational |
| Decision policy | section 5 | autopilot target policy `agentsmith-autopilot/2` | per-lead action selection not built |
| Supervision | Sentinel (`sentinel-plan.md`, unchanged) | Engine evaluation registry and hub view | I7 prerequisites open; I8 not built |

### 3.2 Engines and AI specialists (2026-12-03)

| Component | In code | In the production image | Runs in production | Trustworthy evaluation |
|---|---|---|---|---|
| Structural analysis | yes | yes | **yes** (autopilot runs) | development and sealed-corpus measurements in the registry; no adjudicated production outcome |
| Independent challenge (execution validators) | yes | yes | **yes** | not measured against human verdicts |
| Slither stage | yes (runner, strict report schema) | **no** (no binary) | no | stand-in tests; one real-binary test, gated |
| Foundry reproduction | yes (section 1.1) | **no** | no | qualification fixtures only |
| APEX | yes, shadow and measurement only | no | no | never evidence by design |
| Weirdness v0 | yes, experimental | no | no | noisy by its own measure |
| Claude specialists (scoping, accounting, path, assumptions, liveness, hunter, reproducer, challenger) | attended only: an operator runs them and imports the result | no | no | no adjudicated outcomes |
| Grok | Council chat participant only | chat only | **not a research engine**: no research execution path exists | none |

Registered is not capable. The application calls no AI model in production today.

### 3.3 The twelve specialist capabilities

`intelligence-model-compatibility.md` (2026-11-28) remains the assessment: **none exists as a learned model**. Deterministic
precursors exist for protocol understanding (the shared model), self-model (capability declarations and abstention codes) and linked
memory (the 0007 records and lead history). The owner's list (participant structure and history, lifecycle and phase, mechanism and
causality, future and prediction, self-model, opportunity, counterfactual and action, consequence, failure attribution, memory,
discovery, attention) maps onto that assessment; where the names differ the assessment's row applies, and no row is "trained".

Each capability is built with the simplest technology that does its job (a rule, retrieval, a statistical model, a learned model
or an AI agent), only when its prerequisite data exists, and only if it beats a frozen baseline on unseen material. **A model is
added because it improves a measured capability, never because the architecture has a slot for it.**

**There is no `brain_v1` for this project (owner, 2026-12-03).** Models in other projects of the owner's (trading) are not part of
AgentSmith Brain and are not inventoried here. No file named `brain_v1`, `discover.py`, `selfmodel.py` or `propose.py`, no model
weights and no training set exist in this repository. Nothing is recreated under those names.

---

## 4. Shared contracts

Five record kinds make up the shared investigation state. Every engine reads and writes through these; none keeps a private truth.

| Contract | Meaning | Carried today by | To add |
|---|---|---|---|
| **Observation** | a fact about the target, with the source hash it was read from | shared model sections, evidence spans | coverage: what was examined, by which method, and what could not be |
| **Lead** | a falsifiable claim anchored to observations | `hypotheses` | expected impact, stated confidence (as a prediction, section 4.1) |
| **Action** | something done or deliberately not done, decided **before** its outcome is known | autopilot policy verdicts (target level only) | the decision ledger |
| **Outcome** | what an action produced | evaluations, reviews, step results | reproduction reports; a human outcome with a richer vocabulary |
| **Experience** | the linked whole, with its lesson, written once the investigation is settled or stopped | nothing | the experience store |

Common fields on all five: id, investigation (run) id, producer kind, id and version, time, the input hash it was derived from,
and links to the records it rests on. All five are append-only: a correction is a new record that points at the old one.

### 4.1 The decision ledger

Recorded **before** the outcome exists, in the same transaction as the work it causes: what was observed; every candidate action
considered, with its features and their sources; the action taken; **each action not taken and why**; the expected result, cost and
time. Completed later: actual cost and time, the result, and the verified outcome. A prediction is never written after the fact.

Exists: `engine/decisions.ts` and the tables `research_decisions` and `research_decision_candidates` in draft 0010; the autopilot's
`research_policy_verdicts` in production (target decisions, including refusals with the rule that refused). Not applied in
production: drafts 0009 and 0010.

---

## 5. Decision policy

The first policy is **transparent deterministic rules**, frozen and versioned, and it is the baseline every later policy must beat.
It may rank targets and leads, choose among explicitly permitted actions, spend inside existing caps and stop by a written rule. It
records every decision.

**No learned attention, routing or stopping policy is introduced until calibration has a defensible baseline** (owner, 2026-12-03).
The first learning question is the smallest useful one: *which leads survive independent challenge and, later, human adjudication?*
Surviving challenge is never treated as confirmed truth. No model or agent approves its own improvement.

Promotion of any change: a stated hypothesis; preregistration in the experiment ledger; a versioned candidate; the frozen baseline
kept; evaluation on unseen material with controls and a placebo; independent review; a measured improvement; the owner's approval.

---

## 6. Security Knowledge Library

Design: `security-knowledge-library-design.md`. **It does not exist as a system.** No source has been ingested. Before any ingestion
each named source (DeFiHackLabs, SWC Registry, Trail of Bits publications, Web3Bugs, Code4rena, Sherlock, Solodit) needs its licence
and terms verified for automated collection, redistribution and training use; unverified sources are not ingested. The isolation
gate **G-KISO** must be implemented and independently verified before library material can come near sealed evaluation material.
Whether retrieval helps is a question to measure (no library, real retrieval, placebo retrieval), not an assumption.

---

## 7. Authority boundaries

Enforced in application logic, database grants and execution controls, never only in a prompt. The Brain is autonomous inside its
approved envelope and never at its edges. It never, by itself:

- raises an API budget or a daily cap, or widens a permission;
- changes an approval requirement, or approves its own change;
- creates paid infrastructure;
- submits a report, stakes, pays a fee, or completes identity checks;
- touches a live chain;
- promotes a learned policy;
- reads sealed evaluation answers.

Existing controls it inherits unchanged: owner-signed approvals (0034, 0035), the autopilot policy and daily cap, the AI budget
gateway (US$25 a month, US$1 a day, US$0.50 a run), restricted database roles, append-only research records, and the rule that
nothing is submitted automatically. Sentinel supervises and measures; it rewrites no engine, changes no policy and promotes no model.

---

## 8. Build order

Dependency order, on the existing roadmap (`../ROADMAP.md`, workstream N). Each step ships through build, test, merge, release,
deploy and verification, and is reported at the level it actually reached.

1. **Truth loop** on known-answer cases, locally: reproduction for one class end to end, a human verdict, an experience record.
2. **Decision ledger** alongside it.
3. **Human adjudication interface** in the hub.
4. **Reproduction in production**: a tools image and an isolated place to run it (each needs the owner's approval).
5. **Rule baselines** frozen; calibration measured against adjudicated outcomes.
6. **Knowledge Library**, after the source audit and G-KISO.
7. **Individual and collective evaluation** on the approved held-out benchmark (Phase 5.8).
8. **Learned components**, one at a time, each against its frozen baseline.
9. **Wider autonomy**, only when the steps above are measured.

The Brain tab in the hub (`#/brain`) shows the loop from stored records: a stage with no records stays dark.
