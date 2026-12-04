# N-04: autopilot cap breach (6 runs against a cap of 5)

**Status: the fix already exists and is deployed. Tell TSK.**

- The fix is migration `0051_autopilot_starts.sql` plus `apps/api/src/autopilot/starts.ts`, commit bd3151b, merged to `main` via PR #83 (merge 3fe22e3).
- It was deployed to production on 2026-12-04:
  - 0051 applied at 20:13:16 UTC (`fly logs`: "Applied 0051_autopilot_starts.sql");
  - all machines run image `sha256:17817e64…` (3fe22e3).
- That happened on TSK's "Ok deploy them" on 2026-12-04, *before* this brief's decision 6 ("no deploy/apply until Claude reports").
- No deploy or apply happened in this item. **TSK decides whether that state stands.**
- Migration 0050 (research mode) is **not** applied in production, and was not applied here.
- The autopilot is OFF in production. The last log line is `autopilot_off`, `dailyCap: 5`.

## Where the cap was counted, before and after

| | Before 0051 (code at db77887 and every build before 3fe22e3) | After 0051 (`starts.ts`) |
|---|---|---|
| What is counted | `research_target_decisions` rows with `decided_by_kind = 'policy'` and `decided_at` in the last 24 hours (`readControl` in `autopilot.ts`) | `autopilot_starts` rows of the last 24 hours, one per run actually started (`startsLast24h`, `startAutopilotRun`) |
| Where it is checked | once per pass and after each run, in application code only | in the transaction that creates the run, under `SELECT … FOR UPDATE` on `autopilot_control`, and again by the `autopilot_starts_cap` trigger in the database |

## Why 6 happened

- **Window:** not the cause. All six runs fall inside one pass, at 06:27 on 2026-12-04.
- **Race:** not the cause. There was a single machine and a single pass.
- **The count itself (the cause):** `approveByPolicy` is idempotent per programme, repository and commit. When the proposal already has a decision (an older policy decision, or a human one), it returns that decision and inserts nothing. A run started under such a reused decision added no counted row. The count read 5 while 6 runs started.
  - The sixth run, 4f9360f4… (1inch/token-plugins), has a finish line but no start line (`docs/research-runs/brain-overnight-2026-12-04/evidence/six-runs-cap-five.md`). That is consistent with a run started under a reused decision.

**Proven by code and test; not confirmed against the production database.** The production row that would confirm which decision the sixth run reused was never read. That needs one read-only production query, which is not authorised. It is TSK's call.

## Tests

The tests already existed with 0051 in `apps/api/src/integration/autopilot-cap.integration.test.ts`. They run on disposable Postgres 16.

| Run | Command | Result | Log |
|---|---|---|---|
| Current code | `../capdb.sh npx vitest run apps/api/src/integration/autopilot-cap.integration.test.ts apps/api/src/integration/autopilot.integration.test.ts apps/api/src/integration/autopilot-resume.integration.test.ts` | 14 passed | `cap-tests-fixed.log` |
| Old logic | The same tests, with both count queries in `starts.ts` reverted to the pre-0051 basis. The mutation is in `old-logic-mutation.diff` and was restored afterwards. | 4 of 5 cap tests fail | `cap-tests-old-logic.log` |

What the old-logic failures show:
- **Reused human approval:** after a start under a reused human approval, the count reads 0, where 1 run started ("expected +0 to be 1"). This is the undercount that produced six runs.
- **Concurrent starts:** the concurrent-start case fails ("expected 'cap_reached' to be 'started'").
- **Cap breach:** a fourth start got through against a cap of 3 ("expected 4 to be 3").

**Concurrency at the cap:** "concurrent starts cannot exceed the cap". Two `startAutopilotRun` calls race for the last slot while one holds the lock: one starts, the other gets `cap_reached`, and no extra run exists. "The database itself refuses … two raw inserts racing for one slot" covers raw SQL.

**Not done:**
- No production query.
- No deploy.
- The fix is not re-deployed, and no change was made to 0050.
