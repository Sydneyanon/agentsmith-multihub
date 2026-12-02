# Sentinel (I8): prerequisites and interface status against the evidence (2026-12-02)

**Design baseline:** `docs/architecture/sentinel-plan.md` (unchanged; not redesigned here). **Sequencing:** I8 stays last in
`usx-multi-engine-integration-roadmap.md` and depends on I7 (combined-intelligence measurement). **No Sentinel code exists** (checked:
no `sentinel` symbol in `apps/`, `scripts/` or `db/` on main) and none is proposed until the prerequisites below are met. Evidence
for every row: `docs/architecture/engine-capability-audit-2026-12.md` (§6 "Data available for Sentinel") unless stated.

## 1. Where the I-chain stands
| Step | Status | Evidence / gate |
|---|---|---|
| I1 Foundry templates compile from the verified profile | done (dev) | `a4999f8` |
| I2 Compile consistency + failure suites | done (dev, tests) | `ac7f18a` |
| I3 USX deployment recipe | I3a done (schema, static validation); **I3b blocked** | `4ff4480`; owner gate G-D4 |
| I4 APEX improvements (AP-1/AP-2) | not started (owner hold) | audit: every earlier APEX limitation still in the code |
| I5 Foundry invariant engine v0 | not started | owner gates G-TR, G3 |
| I6 Cross-engine exchange (linker) | not started | owner gates G-ENF, G4 |
| I7 Combined-intelligence measurement (arms + scorer) | not started; sealed arms paused | owner gate G5; G-SEAL paused |
| **I8 Sentinel** | **design only** | depends on I7 |

## 2. Plan components versus what exists
| `sentinel-plan.md` component | Exists today? | Evidence |
|---|---|---|
| §4.2 engine plug-in contract `agentsmith-sentinel-engine/1` | **No** | no implementation; per-engine outputs are unindexed jsonb with a different shape per engine |
| §4.3 data model (sentinel tables) | **No** (draft outlines only) | no migration or draft; note: the plan left 0035–0039 for the knowledge library and 0040–0045 for Sentinel, and 0035 is now taken by `0035_research_approval_signatures.sql` (on main, not in production): numbers must be reassigned at drafting time |
| §4.4 reading existing records | **Partly possible** | hypotheses, evaluations (+ provenance 0015), independence views (0016), `workflow_steps` status/output, `audit_events` |
| §4.5 weakness classes / cause codes | **No** for APEX (all 13 USX abstentions classify `other`); **yes** for Foundry template abstention codes; partial elsewhere |
| §4.6 monitoring the challenge system | **Partly**: evaluator ids/versions and outcomes recorded; no substrate column, so parser↔parser agreement is over-credited (0019 not built) |
| §6 metrics: precision, FP rate, FN rate, calibration, cost per verified discovery | **Not computable**: **0 human-adjudicated real-code outcomes**; `hypothesis_outcomes` exists only as draft 0009 (T-144), never applied |
| §6 metrics: reproducibility, evidence quality, uniqueness, per-class counts, abstention causes | **Computable now** from stored records (lead key scheme 2, investigation relations, `findings.ts` tiers, re-derivation hashes) |
| Dedicated Sentinel dashboard | **No** (the hub Operations view shows runs, not engine performance) |

## 3. Signals per engine (summary of audit §6)
Already recorded: execution status (all), evidence (all, hash-verified spans), cross-engine keys for structural and Slither (Slither only
when the shared model blob is readable), Foundry abstention codes and raw-output hashes, APEX shadow reports (exploration counts).
**Missing:** runtime for analyse/challenge steps; version digests that change when behaviour changes (`SPECIALIST_VERSION="1"` is stale;
Slither class map unversioned); identity rows for Weirdness, APEX and the template author; keys for APEX would-be claims; a uniform
per-step metrics shape; a substrate column; durable human outcomes. Under worker mode D, numbers are `worker_reported`, not verified.

## 4. Prerequisites before I8 starts (each is existing roadmap work, not new)
1. **Ground truth:** human outcome records (T-144 / M3 human review and outcome API) and a real-code held-out set (heldout5 / Phase 5.8),
   so precision, recall and FP rate become computable.
2. **I7 data:** the arms and scorer produce per-engine contribution numbers (B, E_e solo, X, C, P) on at least one evaluated set.
3. **Uniform engine records:** the missing signals in §3 (runtime, behaviour digests, identity rows, APEX keys, substrate column).
4. **Shared model for large repositories** (chunked-blob storage consumed), so lead keys exist for every engine on real protocols.
5. **Isolation demonstrated:** Sentinel reads only non-sealed records; it gets no access to sealed sets, hidden answers or the knowledge
   library's evaluation splits until the Phase 5.8 isolation gates are passed (see `phase-5-8-benchmark-plan.md`).

**Rule kept:** no learning is claimed and no engine is promoted until measured contribution data supports it; Sentinel recommends,
humans decide; baselines stay frozen.
