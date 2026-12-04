# AC-1: the autopilot cap counts actual starts (migration 0051)

Registered 2026-12-04. Status: **built and tested on disposable databases only. Not applied to production, not deployed.** Applying
0051 and releasing the code each need the owner's approval (register row A43).

## Problem

On 4 Dec 2026, the 06:27 UTC autopilot pass started six runs in one minute against a daily cap of five. The hub's count still read 5.

The cap counted **policy decisions** recorded in the last 24 hours (`readControl`: `research_target_decisions` with
`decided_by_kind = 'policy'`). It did not count **runs started**. These two numbers differ whenever a start reuses an earlier decision:

- `approveByPolicy` is idempotent per programme, repository and commit. When a proposal for that exact commit already has a decision, it
  returns that decision instead of recording a new one (`apps/api/src/approvals/store.ts`, `approveByPolicy`, "prior" branch). The
  earlier decision can be a human approval, or a policy decision older than 24 hours.
- `startApprovedRun` then starts the run under that decision, or returns the run it already has (`reused: true`). The pass logged
  `autopilot_run_started` either way.
- Nothing new is counted, so the cap check after the start still sees the old number.

A second gap: two passes running at the same time (an overlap of scheduled machines, or a manual run during a scheduled one) each read
the count, and both could start the last slot. Nothing serialised the check and the start.

Which of the six runs took the reuse path in production is not confirmed. That needs one read-only production query, which this work did
not run. The correction below covers every reuse path, whichever it was.

## Change

| Part | What |
|---|---|
| `db/migrations/0051_autopilot_starts.sql` | New append-only table `autopilot_starts`: one row per run the autopilot starts, with the decision used, its kind (human or policy), `decision_reused` and `run_reused`. A `BEFORE INSERT` trigger locks the `autopilot_control` row, recounts the last 24 hours and refuses the insert when the switch is off or the cap is reached. Rows cannot be updated, deleted or truncated. Only the owner or a listed approver can insert. |
| `db/rollbacks/0051_autopilot_starts.rollback.sql` | Exact rollback (drops the table and function). |
| `apps/api/src/autopilot/starts.ts` | `startAutopilotRun`: in one transaction, lock the control row, recheck switch and count, create (or take over) the run under the approval, and record the start. A refused start rolls back the run it would create. A run already recorded is never counted or executed again. |
| `apps/api/src/approvals/store.ts` | `startApprovedRun` split so the run can be created inside the caller's transaction (`startApprovedRunIn`). Behaviour unchanged. |
| `apps/api/src/autopilot/autopilot.ts` | The cap counts `autopilot_starts`. The pass starts runs only through `startAutopilotRun` and stops on `cap_reached` or `off` from it. Without 0051 the pass starts nothing (`not_installed`), so new code on an old database cannot undercount. Unfinished runs recorded as starts are resumed even when their decision was human. |
| `db/runtime-grants.json` | The runtime role gets `SELECT` on `autopilot_starts` only (the hub shows the count). |

Production limits are unchanged: the switch, the cap value (5) and the policy rules are as they were.

## Guarantees and the tests that check them

All on disposable Postgres 16 databases (`apps/api/src/integration/autopilot-cap.integration.test.ts`):

1. A start under a **reused human approval** is recorded (`decision_kind: human`, `decision_reused: true`) and counted. With a cap of 1,
   the next pass returns `cap_reached`. The test also shows that the old count reads 0 for the same state.
2. **Concurrent starts:** with one slot left, start A holds the lock while start B begins. B waits, then returns `cap_reached`. Exactly
   one run is created.
3. **The database enforces it**, even for raw SQL: two transactions each create a run and race to record it for the last slot. The second
   is refused (`autopilot_cap_reached: 3 of 3`) and its run is rolled back with it. With the switch off, a start is refused.
4. A recorded start is never counted twice or re-executed. Starts cannot be updated, deleted or truncated.
5. The rollback restores the schema exactly, and the autopilot then refuses to start runs (`not_installed`).
6. Upgrade path: 0051 applies alone on the migration set production has today, keeping the switch and the cap value
   (`migration-0034-upgrade.integration.test.ts`).

## Test results (branch `claude/autopilot-cap-starts-1796410100`)

| Suite | Result |
|---|---|
| Typecheck | pass |
| Unit (`npm test`) | 2,001 passed, 26 skipped, 0 failed |
| Integration, 14 neighbouring suites (autopilot, autopilot-cap, autopilot-resume, research approvals, approval gate, signed approvals, worker approval gate, both migration suites, 0034 upgrade, runtime role, R1 role, acquisition, research memory draft) | 14 files, 144 passed, 0 failed |
| Autopilot suites under the restricted runtime role (`TEST_RUNTIME_ROLE=1`) | 14 passed |

The full integration suite was not rerun for this change; the one known pre-existing failure (worker-loop recovery) is investigated
separately.

## Rollout (not done; needs approval)

1. Approve A43.
2. Take a database backup, then apply 0051 with the migration runner as a one-off (`docs/database-migrations.md`). Autopilot stays off.
3. Release the image with this code to the API and the autopilot machine.
4. Check `GET /v1/autopilot`: `started_last_24h` now counts starts (0 right after the migration, since earlier runs are not backfilled).

Order: either order is safe. Code before the migration starts no run (`not_installed`); the migration before the code adds a table the
old code ignores.
