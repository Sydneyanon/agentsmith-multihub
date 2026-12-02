# Migration 0034 (human-approval gate) and the private worker endpoint: release candidate and activation gates

Status (2026-12-02): **implemented and verified in development; NOT applied to production; worker endpoint NOT enabled.** Owner decision
2026-12-02: build and verify now; production application and endpoint activation are separately approved, after the four gates below.

## 1. What 0034 changes (`db/migrations/0034_research_approvals.sql`, promoted unchanged from `db/drafts/r4-research-approvals`)
- **New tables (append-only):** `research_target_proposals` (what AgentSmith proposes: one repository, optionally a commit, reasons,
  credibility), `research_target_decisions` (the approve/reject act: who, when, repository, `ref`, `commit_binding`, scope, stages),
  `research_run_approvals` (binds one run to one approval; an approval is used at most once), `research_approver_roles` (roles the
  owner lists as approvers).
- **New triggers:**
  - a DEFERRED constraint trigger on `workflow_runs`: no `repository_research` run can commit without its approval binding, whoever
    inserts it;
  - `workflow_runs_research_binding` (BEFORE UPDATE): no one can change an approved run's type, repository or ref afterwards;
  - approver guards: only the owner of the approval tables (and its members) or an owner-listed role may insert a research run,
    proposal, decision or binding; only the owner may change the approver list; TRUNCATE is refused the same way.
- **Constraints:** a bounty approval must bind an exact 40-hex commit (`commit_binding = 'exact_commit'`); a decision for a proposal
  that named a commit must name the same commit (`approval_commit_mismatch`); approvals expire.
- **One widened CHECK (expand-only):** `repository_monitors.last_outcome` also allows `'proposed'`.
- **Runtime grants:** `db/runtime-grants.json` gains SELECT/INSERT on the three append-only tables and SELECT on
  `research_approver_roles` (the draft overlay, unchanged). No UPDATE, DELETE or TRUNCATE anywhere.
- **Rollback:** `db/rollbacks/0034_research_approvals.rollback.sql`. It drops the approval history with the tables; export first.
- **Ordering:** 0034 needs 0007, 0011, 0012 (applied in production). The runner applies any unapplied file in name order, so 0034
  can follow the already-applied 0049.

## 2. What the private worker endpoint permits (already implemented: option D, migration 0015, `apps/api/src/worker-api.ts`)
- Registered only when `WORKER_API_ENABLED=true` (unset in `fly.hub.toml` and in production). It listens on the private 6PN address only;
  requests arriving on any other port get 404 (and are audited). The public host guard exempts only the private port + `/internal/worker/v1/`.
- Authentication: a run-scoped token (`worker-token-main.js mint`, owner connection, refuses to print to a terminal). Only SHA-256 of the
  secret is stored; comparison is constant-time; tokens expire (bounded TTL) and are revocable; refused once the run is not queued or
  running; failed attempts are rate-limited; every accepted and refused call is written to `audit_events` with the token id.
- Operations: a fixed list (claim, heartbeat, progress, complete, fail, snapshot create/put/seal, stage-specific reads, evidence spans,
  hypotheses). No generic query or write; no update or delete of research records; the API re-derives verdicts, snapshot content and
  structural analysis itself (D1–D3); per-token quotas (D4).

## 3. Production activation gates (owner-set): status

| # | gate | status | evidence / what remains |
|---|---|---|---|
| 1 | **Human approval integrity:** a compromised runtime DB role must not be able to forge an authorised human decision | **NOT MET in production as deployed** | The database refuses decisions from any role that is neither the approval tables' owner nor owner-listed (tested: `worker-approval-gate`, `approval-gate-mandatory`, incl. bypass attempts as the restricted role). The **worker** cannot forge: option D holds no database credential at all. **But the API connects as the owner** (`schema_admin` on Fly; Fly refuses GRANT/REVOKE, `a7-worker-grants.md` §9–11), and the owner is an approver by design. A compromised API process can therefore write a decision. No database-only fix exists on Fly MPG. Options: **(a)** owner-signed approvals: the owner signs the exact decision (repository, commit, scope, expiry) with a key the API never holds; the credential-less worker verifies the signature against a public key baked into its image before it works the run. A compromised API could still write a row, but no worker would act on it. Needs a signing device the owner controls. **(b)** a second, non-owner API role (needs self-managed Postgres, option C). **(c)** accept the residual risk explicitly. Owner decision. |
| 2 | **Least-privilege database access** | **Worker: MET. API: accepted exception** | The worker (option D) has no database credential; it refuses to start with any database URL present (exit 64), tested in `integration/worker-api` ("refuses to start in remote mode when any database URL is present"). The API remains on the owner role (Fly limitation, accepted 2026-11-25; the startup warning "runtime role is not least-privilege" is logged on every boot). Clean-up item: the unused `agentsmith_worker` user and `WORKER_DATABASE_URL` secret should be removed (production change, approval). |
| 3 | **Worker isolation and access control:** the private endpoint cannot be used by unauthorised callers | **PARTLY MET in tests; gaps listed** | Tested: `host-guard-private.test.ts` (real sockets: the private port only); `integration/worker-api` (a token is scoped to its run, leases and per-step operations enforced; expired, revoked and unknown tokens refused; invalid, oversized and unknown operations refused; an explicit allow-list with no update, delete or query; remote mode refuses any database URL); `worker-remote.test.ts` (the token is never taken from the environment, and the worker refuses if any environment value equals it; quota refusals are final). **Gaps:** no dedicated integration test of server-side quota enforcement or of the auth-failure rate limit on `/internal/worker/v1/`; to be added before activation. Also before activation: the Fly dummy-secret check W2 (`docs/security/worker-app-deployment.md`) and a production probe that the public hostname refuses `/internal/worker/v1/*`. |
| 4 | **Operational safeguards:** the worker cannot exceed its run scope or start unapproved research | **MET in tests** | The token is bound to one run; claim returns only that run's steps; the claim query excludes repository_research runs without an approval binding (`worker.ts`), and under `NODE_ENV=production` the gate cannot be opted out (`approvalGatePolicy`); runs cannot be created or retargeted without approval (0034 triggers); the bridge and monitor refuse to run without 0034 (`require-gate.ts`) and, with it, only PROPOSE; quotas bound storage, reads and processing. `WORKER_ONLY_RUN_ID` is an additional scope limit, not relied on as the control. |

**Before any activation request**, in order:
1. Owner decision on gate 1 (a, b or c); if (a), implement and test signed approvals.
2. Apply 0034 (owner approval), then `approvals/unapproved-runs-main.js` (list; cancel any pre-0034 research runs).
3. W1/W2 (worker app, dummy-secret check), the public-hostname probe for gate 3.
4. Enable the private listener; mint one run-scoped token; one attended run.
