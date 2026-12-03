# Draft: Brain decision ledger

**Status: DRAFT. Applied only to throwaway test databases. Production application needs the owner's approval.**

Three append-only tables:

- `brain_decisions`: written BEFORE an action. What was observed (stored values), what was believed, the prediction (or the reason
  none was made), the expected time, cost and information, and why.
- `brain_decision_options`: every option considered, selected or skipped, each with its reason.
- `brain_decision_outcomes`: written AFTER. What happened, actual time and cost, the evidence produced, whether the prediction held,
  whether the investigation advanced, and later the owner's adjudicated outcome. Explanations written afterwards live here only.

Rules the database enforces:

- Exactly one of `prediction` and `prediction_absent_reason` is set. A decider with no basis for a prediction says so.
- An outcome cannot grade a prediction that was never made.
- An outcome's step must belong to the decision's investigation and must not have started before the decision was stored.
- Nothing is updated or deleted. Decisions made before the table existed have no row and are never back-filled.

Writers (`apps/api/src/brain/ledger.ts`), all inactive where the tables are absent:

- the autopilot, for each target it takes or refuses (`target_selection`);
- the reproduction decision rule (`reproduction`), which also grades its own prediction after the Foundry step;
- the owner's verdict, which appends an `adjudicated_outcome` to every decision about that lead.

Relation to the `a29-engine-loop` draft (`research_decisions`, `research_decision_candidates`): that draft records the engine loop's
ranked candidates and depends on the `t144` memory draft. It has no observed/believed/predicted fields and no outcome record. If both
are promoted, the candidates table and `brain_decision_options` should be reconciled into one; recorded here so it is decided then.

Promotion: a numbered migration, the grants merged into `db/runtime-grants.json`, the rollback under `db/rollbacks/`.
