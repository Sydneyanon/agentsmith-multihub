# Worker-loop integration test: "keeps working after the database terminates every connection mid-run"

Test: `apps/api/src/integration/worker-loop.integration.test.ts`. Investigated on 4 Dec 2026 from `main` at 987e4e2.

## Verdict

The test was wrong; the worker loop is not. The fault-injection query chose which backends to terminate by excluding superuser-owned
ones (`NOT r.rolsuper`, added in e3c1739). When `TEST_DATABASE_URL` logs in as a superuser, the pools under test connect as that
superuser, so the query selected none of them. Nothing was terminated, `terminated` stayed 0, and `expect(terminated).toBeGreaterThan(0)`
failed. The recovery path the test exists for was never exercised in that configuration. No production code changed.

## Evidence

- Failure text, every time: `AssertionError: expected 0 to be greater than 0` at the `terminated` assertion; the test itself takes
  about 220 ms (the deliberate 200 ms pause plus the queue work). The other three cases in the file pass.
- The failure follows the login role, not timing or load:
  - Non-superuser login (`agentsmith_test`, `rolsuper = f`): passed on unchanged `main` 5 of 5 times in normal mode and 2 of 2 in restricted mode.
  - Throwaway `SUPERUSER` login on the same cluster, unchanged `main`: failed 3 of 3 with the same message.
- Earlier failing runs logged in as superusers. The PostgreSQL server log shows the 29 Nov runs (`integ1.txt`, `integ2.txt`) connected
  as `postgres@`, and the 4 Dec full run (`integ-hub.txt`, 1 failed, 665 passed) as `hubtest@`. During that run, `hubtest` sessions
  logged no `permission denied to set parameter "session_replication_role"` errors. Non-superuser test logins do log that error for the
  same statements in other runs, which points to `hubtest` being a superuser. That role has since been dropped, so its attributes could
  not be read directly.
- The comment in the old test assumed: "Every connection the worker and the API hold belongs to a non-superuser role". The harness
  does not require that; it accepts any loopback login.
- A second, latent gap came up while fixing this. Logins without `pg_read_all_stats` see `backend_type` as NULL for other roles'
  backends, for example the restricted runtime role `rt_*`. A filter on `backend_type = 'client backend'` would therefore have skipped
  the worker's own connections in restricted mode. The fix does not filter on it.

History: the test came in with 7640094. e3c1739 (26 Nov) added the superuser exclusion, to stop the statement being refused when a
superuser-owned backend was on the database. With a non-superuser login the test has passed since then. With a superuser login it has
failed every time since then.

## Fix (test only)

- The test reads the login role of `db.pool` (the worker's pool) and of `db.ownerPool`. It then terminates the backends on this
  database whose `usename` is one of those roles. Those are exactly the connections the worker and the fixtures hold. The test login can
  always signal them: they are its own, or it holds `pg_signal_backend` for the runtime role, or it is a superuser. A superuser-owned
  backend that is not ours (autovacuum, a psql session) is still never selected, so the problem e3c1739 fixed stays fixed. The query is
  still limited to the test's own database.
- The assertions are tighter than before:
  - `workerTerminated > 0`: at least one connection of the worker's own pool was terminated. Before, any non-superuser backend counted,
    so in restricted mode a terminated owner-pool connection alone could satisfy the check.
  - `terminated === targeted`: every selected connection was terminated, and none was refused.
  - The run-status and "no `step_failed` error" assertions are unchanged. Timeouts and the 200 ms pause are unchanged, and nothing is
    retried or skipped.

## Runs after the fix (5 each, the whole file)

| Login | Mode | Result |
|---|---|---|
| non-superuser (`agentsmith_test`) | normal | 5/5 passed (4/4 tests each) |
| non-superuser | restricted (`TEST_RUNTIME_ROLE=1`) | 5/5 passed |
| throwaway superuser | normal | 5/5 passed (failed 3/3 before) |
| throwaway superuser | restricted | 5/5 passed |

Other checks:

- All worker integration tests (`worker-api-limits`, `worker-api`, `worker-approval-gate`, `worker-loop`): 22/22 passed in normal
  mode and 22/22 in restricted mode.
- `npm run -s typecheck`: exit 0.
- `npm test`: 2001 passed, 26 skipped.
