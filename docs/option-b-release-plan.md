# Option B release plan: migration 0034 + the research worker, manual approvals only (PLAN; nothing applied)

**Owner's preferred activation (2026-11-30):** Option B = migration 0034 (human-approval gate) + the research worker, every run
approved by the owner in the hub; **no** scheduled bounty bridge, monitor or enrichment; discovery off. **Nothing here is approved.**
No step below is taken without the owner's explicit approval of this plan. It is separate from the USX gate sequence and changes no
preregistered material.

## 1. What the code now guarantees (development; tests on disposable databases)

| requirement | how | evidence |
|---|---|---|
| every run-creation path needs a recorded human approval | 0034 deferred trigger on INSERT; BEFORE UPDATE binding trigger (no conversion, no retarget) | `approval-gate-mandatory.integration.test.ts` (`c741d4e`), `research-approvals.integration.test.ts` |
| automatic creators fail closed without 0034 | bridge and monitor refuse in library and CLI | same |
| **the worker claims only approved runs** | `worker.ts claimNext`: where the gate exists, a `repository_research` step is claimable only if its run has an approval row (onlyRunId and expired-lease reclaims included) | `worker-approval-gate.integration.test.ts` |
| **the worker fails closed without the gate** | `approvalGatePolicy`: `NODE_ENV=production` always "require"; the claim refuses and `worker-db-main` exits 78 if the tables or either trigger are missing or disabled | same (process test: exit 78) |
| **runs queued before 0034** are never executed | not claimable (above); listed read-only and cancelled only on request with audit events: `approvals/unapproved-runs-main.ts` | same |
| **the worker cannot approve its own work** | grant profile `worker` (`db-roles.ts WORKER_PROFILE_EXCLUDED`, `RUNTIME_GRANTS_PROFILE=worker`): no INSERT on `workflow_runs`, no INSERT/UPDATE on proposals, decisions, approvals; SELECT only on the 0034 tables | same: each refused with `permission denied`; retarget refused; trigger disable/drop, replication-role switch and approval deletion refused |
| engine-loop and attended run creators (operator CLI) | no approval recorded, so the 0034 trigger refuses them (fail closed). Not individually tested; covered by the raw-insert test of the trigger | — |

## 2. Production blockers found (must be resolved before any activation)

1. **No restricted role exists in production.** `docs/db-roles.md`: production's `DATABASE_URL` is `schema_admin`, the owner of every
   table. The A7 plan to grant a restricted `agentsmith_worker` failed on 2026-11-27 ("MPG system roles cannot be modified"; nothing was
   granted). The worker must not run as `schema_admin` (an owner can disable triggers). **Needed:** a worker login role that Fly
   Managed Postgres allows us to restrict (a user created through Fly's user management rather than a provider system role; exact
   method UNVERIFIED, to be checked against Fly's documentation with the owner), then `RUNTIME_GRANTS_PROFILE=worker` applied to it,
   and `HUB_REQUIRE_RESTRICTED_DB_ROLE=true` so the worker refuses to start on any other role.
2. **Runs queued since the 29 Nov release.** GitHub-URL intakes were queued without approvals. They are harmless (no worker), and after
   0034 they become unclaimable, but they must be listed and then cancelled or re-submitted (step 5 below).
   **Research 2026-11-30 (read-only; docs.fly.io was not reachable from the development environment, so this rests on search
   summaries and two GitHub issues, not the primary docs):** Fly Managed Postgres offers exactly three fixed roles, `schema_admin`,
   `writer` and `reader` (`fly mpg users create <cluster> -u <name> -r <role>`; `fly mpg users set-role`); GRANT/REVOKE on them is
   refused ("MPG system roles cannot be modified", SQLSTATE 42501). No custom least-privilege role is documented; whether
   `CREATE ROLE` by `schema_admin` works is UNVERIFIED. Consequence: the worker profile cannot be applied by grants on MPG. Options:
   (a) a `writer` user for the worker (not an owner: it cannot disable, drop or alter the 0034 triggers) **plus** an in-database
   guard that refuses inserts into `workflow_runs` and the three approval tables unless `current_user` is the approver role
   (**owner chose (a) on 2026-11-30; built in draft 0034 at `b65beab`**: `research_approver_roles`, `research_is_approver()`, TRUNCATE
   guards, `pg_temp` pinned last; tested against a writer-like role on disposable databases. Still to confirm on the real MPG `writer`:
   its exact privileges, via Fly support, questions 2–3); (b) ask Fly support whether custom roles or `CREATE ROLE`
   are possible; (c) a database where roles can be restricted (a different service; cost and migration effort). The owner decides.

   **Live probe attempt 2026-11-30 (this session; cluster `agentsmith-hub-db` = `vmkq609zgdqr35ln`, org tsk-985):** confirmed via the
   flyctl API that the cluster has exactly two users — `fly-user` (schema_admin) and `agentsmith_worker` (**reader**) — and that
   `fly mpg users` offers only the roles schema_admin/writer/reader. The intended empirical test (create a throwaway `writer` user,
   inspect its role memberships, attempt `ALTER TABLE … DISABLE TRIGGER` in a rolled-back transaction) **could not be run from this
   environment:** (i) this session's Fly token is read-only — `fly mpg connect` returned "Read-only tokens can only access credentials
   for reader users", so no writer user can be created here; and (ii) the container cannot establish Fly's WireGuard tunnel
   (`*.gateway.6pn.dev` does not resolve), so no psql session to the cluster is possible from here at all. **No production change was
   made** (read-only API calls only; nothing created). The empirical confirmation therefore still needs either Fly support's answer
   (the drafted questions), or a probe run from an environment with a read-write Fly token and WireGuard access (e.g. during the
   Option B release, before go-live). **What does NOT need a probe:** the approver guard's safety (b65beab) depends only on the worker
   role being unable to disable/drop the guard's own triggers, which in PostgreSQL requires ownership of the table (membership in the
   owner role) or superuser — a `writer` is neither (schema_admin owns the tables; MPG's writer is not a superuser). This is a hard
   PostgreSQL rule, not MPG-specific, so option (a) is sound on the standard model; the outstanding Fly-support check is belt-and-braces.
3. **The API also runs as `schema_admin`.** Not a blocker for Option B (the API is the approver), but noted: the 0034 overlay's
   INSERT grants are for an API runtime role if one is ever introduced; the worker never gets them.

## 3. Release steps (each one needs the owner's go; in order; stop at the first failure)

1. Promote 0034: move `db/drafts/r4-research-approvals/0034_research_approvals.sql` to `db/migrations/`, the rollback to
   `db/rollbacks/`, merge the overlay into `db/runtime-grants.json`; add 0034 to `deploy/next-release.json`. (The runner applies
   unapplied files in name order, so 0034 after the applied 0049 is fine.) Full test suites, both modes.
2. Build and smoke-test the image from committed code; record it in `deploy/release.json` as a candidate.
3. Database backup (Fly snapshot) and a dry run of 0034 inside a transaction that is rolled back.
4. Apply 0034 with the migration runner (owner role). Verify: both tables and both triggers present and enabled.
5. Run `unapproved-runs-main.js` (read-only) and show the owner the list. On the owner's instruction: `--cancel --by owner`
   (audit events written), or re-submit chosen targets through intake (which records a manual-intake approval).
6. Deploy the API on the new image (the approval routes and the gated remote-worker claim). Verify `/health/ready`, the hub's
   Research approvals view, `GET /v1/research/proposals` → `installed: true`.
7. Create the worker role (blocker 1) and apply `RUNTIME_GRANTS_PROFILE=worker`; verify with `assessConnectedRole` (no owner, no
   trigger control, no write on approvals).
8. Create the `research-worker` machine (fleet entry) with `NODE_ENV=production`, `WORKER_DATABASE_URL=<worker role>`,
   `HUB_REQUIRE_RESTRICTED_DB_ROLE=true`, `STRUCTURAL_ANALYSIS_ENABLED=true`, **no** `DISCOVERY_ENABLED`, **no** AI keys. Verify the logs:
   `worker_role_verified`, no `worker_approval_gate_missing`, idle.
9. First run, owner-driven: the owner approves one repository at one exact commit in the hub, starts it, and watches the run reach a
   dossier in Operations. The bridge and monitor stay unscheduled.

## 4. Rollback (any step)
- Stop the worker machine (`fly machine stop`), then destroy it if not needed.
- Redeploy the API on the previous image (`5c12ebe`, `registry.fly.io/agentsmith-hub@sha256:7fca9726…`).
- Revert 0034 with `db/rollbacks/0034_research_approvals.rollback.sql` **only after exporting** the approval tables (the rollback
  drops approval history).
- Revert the worker role's grants by revoking all (`apply-runtime-grants` revokes before granting).

## 5. Cost (estimate, not checked against Fly's current price list)
One always-on worker machine, shared CPU, 1–2 GB memory (structural analysis of a medium repository): roughly **$5–12 per month**,
plus negligible storage. No AI spend (the worker calls no model). The API and collector are unchanged.

## 6. Relation to the roadmap
This is the older execution plan's Track A (worker → first adjudicated outcome, its M8), kept separate from the system-understanding
plan's M0–M11 and the USX gates. It does not change F, the slice baseline or any sealed material. **Untouched-target rule (M11, test
5):** every production research run is a touch; each run's repository is to be logged so the untouched-target selection can exclude it.
