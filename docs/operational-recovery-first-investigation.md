# First controlled investigation: worker safety review and proposal (2026-12-02, AWAITING OWNER APPROVAL)

Operational Recovery steps 2 and 3. Nothing in this document has been run. Production is unchanged.

## 1. Worker safety review (step 2)

### 1.1 The two worker modes, and which one is possible
| | Direct DB worker (R1) | Remote worker, option D (`WORKER_STORE=api`) |
|---|---|---|
| Credential | `WORKER_DATABASE_URL` (`agentsmith_worker`) | one run-scoped token; **no database URL at all** (any DB URL present: exit 64) |
| Status | **Not possible.** Fly MPG refuses every GRANT and REVOKE (`a7-worker-grants.md` §9, §11). The user is `reader` only, so it cannot write; `writer` adds DELETE on every table plus budget/approval tables, which was ruled out. | **Built and tested in dev; never run in production.** The API side (0015) is applied; the listener is off. |
| Verdict | Retire. The unused user and secret should be removed (separate approval). | **Use this.** |

### 1.2 What the option D worker can do
- **Database:** nothing directly. Every read and write goes through a fixed list of operations at `/internal/worker/v1/` on the API
  (`worker-api.ts`): claim, heartbeat, progress, complete, fail, snapshot create/put/seal, the reads its stage needs, evidence spans and
  hypotheses. There is no generic query, no generic write, and no update or delete of any research record.
- **What the API does not trust it with:** verdicts (the API runs validators itself), snapshot content (the API re-fetches the pinned
  commit from GitHub and checks every byte before sealing), and analysis results (the API recomputes structural analysis itself). Only the
  optional Slither stage is stored as worker-reported, and it stays off in this proposal.
- **Scope:** the token is bound to one run; with `WORKER_ONLY_RUN_ID` and `WORKER_EXIT_WHEN_RUN_DONE=true` the worker also exits when
  that run ends. Per-token quotas cap storage, blobs, reads and processing time. Every call, accepted or refused, is written to
  `audit_events` with the token id, never the token.
- **Network:** outbound to the API's private address (`agentsmith-hub.internal:8081`, Fly private network, not public) and GitHub (archive
  download of the pinned commit). No inbound ports.
- **Side effects:** rows for one run (step state, snapshot, blobs, structural analysis, hypotheses, evidence, dossier), audit events,
  GitHub API quota on the hub's token (D2 verification; a few calls). No submissions, no messages, no spend beyond one short-lived Fly
  machine. Nothing leaves the system.

### 1.3 Blockers that remain (each fails closed today)
1. **0034 approval gate is not in production.** Both the worker and the API construct their worker with `approvalGatePolicy`, which is
   always `require` under `NODE_ENV=production`, so nothing is claimable until 0034 is installed. That is correct behaviour, not a bug.
   0034 is a draft. Applying it means promoting it into `db/migrations/` and shipping a new release.
2. **Release scope.** Production's applied set is 0001–0007, 0011–0017 and 0049 (0017 and 0049 applied 2026-11-29 per
   `deploy/release.json`; an earlier version of this document wrongly said they were not applied). Merged `main` ships the same set
   (`deploy/next-release.json`). Shipping 0034 means promoting the draft into `db/migrations/` and adding exactly `0034` to that plan,
   which is a code change and a new release.
3. **Worker listener off.** `WORKER_API_ENABLED` is unset; port 8081 refuses connections.
4. **No worker app.** `agentsmith-worker` does not exist (W1).
5. **Token delivery not verified on Fly (W2).** The worker reads its token from a file and refuses to start if any environment variable
   holds the same value. Whether Fly's `--file-secret` also exports the value into the environment is unverified. A dummy-value check
   comes first. If it fails, the worker fails closed; it does not leak.
6. **No outcome or human-review API (B-M3).** A run can finish with a dossier and be shown in the Operations view, but there is no way
   to record your verdict on a finding yet. That does not block this run. It does block calling any finding "confirmed".

### 1.4 Verdict
Option D is safe enough for one attended run **once blockers 1–5 are cleared**. Its residual exposure is one run, one token (24 h at most,
revocable), quota-bounded, with every action audited.

## 2. Proposed controlled investigation (step 3)

### 2.1 Target: selected, not yet named (P1 did not run)
- **2026-12-02, first attempt:** the read-only query was refused by this session's permission check. Not worked around.
- **2026-12-02, owner-approved attempt:** the query **did not execute**. `fly ssh console` could not build its tunnel
  (`lookup ord2.gateway.6pn.dev on 8.8.8.8:53: no such host`). One identical retry gave the same error. No other route was tried
  (no `fly machine exec`, no public API, no permission change). Nothing reached production; no target was identified.
- The public feed carries no repository data, so it cannot name a target on its own.

**The exact P1 script** (sha256 of the file `0220467354aecb54b4165bab842bd1cfca774cc371fe6dc26bb2bab0a04e6dce`), to be run by the owner
inside `fly ssh console -a agentsmith-hub` on the API machine, from `/app`, with the machine's own `DATABASE_URL` (Fly MPG database
`fly-db`):

```js
const {Client}=require('pg');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:30000});await c.connect();
await c.query('BEGIN READ ONLY');
const r=await c.query(`SELECT p.id, p.project_name, p.status, p.verification, m.repository, m.verification_status, m.confidence, m.discovery_method, m.default_branch, m.repository_github_id, m.note, m.source_url, m.last_checked_at
 FROM bounty_repository_mappings m JOIN bounty_programs p ON p.id=m.bounty_program_id ORDER BY m.verification_status, p.project_name`);
console.log(JSON.stringify(r.rows));
await c.query('ROLLBACK');await c.end();})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
```

Selection rule applied to its output (together with each programme's eligibility tier, which `classifyEligibility` computes from the
same `bounty_programs` rows and the public feed publishes by programme id):
- the programme is `official_confirmed`, tier `eligible`, status `active`;
- the mapping is `officially_confirmed`, `discovery_method = 'official_page'`, `high` confidence, no `archived` note;
- the repository is public Solidity, within acquisition limits; the in-scope contracts are named on the programme page.

### 2.1a Commit pinning (P4): the mapping has no commit
`bounty_repository_mappings` (0014) records `repository`, `default_branch` and `repository_github_id`, and **no commit**. No other applied
table pins one for a mapped repository (`repository_monitors.last_head_commit` exists, but the monitor has never run). A branch name is not
a pin. The commit is therefore read from GitHub and pinned at approval:

1. From the P1 row: `repository`, `default_branch`, `repository_github_id`.
2. Read the branch head: `GET https://api.github.com/repos/<repository>/commits/<default_branch>` (public, read-only). Tool: `node dist/apps/api/src/approvals/pin-commit-main.js --repository <owner/name> --repository-id <mapping id>` does steps 2–3 and refuses on an id mismatch, an archived repository or a malformed commit (`apps/api/src/approvals/pin-commit.ts`). Check that the
   returned repository id equals `repository_github_id` (guards against a rename or transfer) and that the repository is not archived.
3. Record in the proposal: full 40-hex `sha`, `https://github.com/<repository>`, the branch, the UTC retrieval time, the source
   ("GitHub REST commits endpoint, branch head"), and the programme's in-scope paths with their evidence URL.
4. The owner approves **that exact commit**. Under 0034 a bounty approval must be `commit_binding = 'exact_commit'` with a 40-hex `ref`
   (CHECK constraints), and a decision whose ref differs from the proposal's commit is refused (`approval_commit_mismatch`).
5. The run is created only in targeted mode with `--commit <sha> --approval <decision id>`. Acquisition resolves exactly that commit and
   refuses if GitHub resolves it to anything else (`commit_mismatch`, `github-source.ts resolveCommit`); D2 re-verifies the snapshot
   against the same commit before sealing. Trigger `workflow_runs_research_binding` stops anyone changing the run's repository or ref later.
6. If the branch head has moved between steps 2 and 5, nothing follows it: the approved commit is still the one analysed. Analysing a newer
   commit is a new proposal and a new approval. If the approved commit is no longer reachable on GitHub, the run fails and is reported.

Identifying a repository in P1 starts nothing: no acquisition and no run exist until P4 is approved.

### 2.2 Exact boundaries
| item | value |
|---|---|
| Runs | **one** `repository_research` run, created by the bridge in targeted mode with your approval id (`promote-main --programme <key> --repository <repo> --commit <sha> --scope-paths <in-scope files> --approval <decision id> --structural --max 1`) |
| Stages | acquisition, dependency resolution, structural analysis, challenge (API-run validators), dossier. **Off:** Slither, APEX shadow, engine loop, Foundry/fork execution, any model calls |
| Worker | option D; one machine; `--restart no`; `WORKER_ONLY_RUN_ID=<run>`; `WORKER_EXIT_WHEN_RUN_DONE=true`; `STRUCTURAL_ANALYSIS_ENABLED=true`; nothing else enabled |
| Token | one, run-scoped, TTL 6 h, minted with output piped straight into the worker app's secret store (never displayed) |
| Network | worker: hub private address and GitHub only. No RPC, no chain access, no contact with the programme |
| Spend | one small Fly machine for the run duration (minutes to under an hour). No new accounts, no paid services |
| Not done | no submission, no report to the programme, no recurring schedule, no second run, no bridge/enrichment/monitor schedule |

### 2.3 Stop conditions
Stop and report if any of these happens: worker exits 64, 77 or 78; a step fails twice; any quota is exceeded; snapshot verification
(D2) fails; the run exceeds 60 minutes; any write appears outside this run; or the hub's health check fails.

### 2.4 Rollback
- Revoke the token; unset the secret; destroy the worker machine (W6).
- Turn off `WORKER_API_ENABLED` by redeploying the previous image (`5c12ebe`) if anything misbehaves.
- 0034: `db/rollbacks/0034_…` exists but drops approval history, so it is used only if the release itself is withdrawn.
- The run's rows are append-only research records; they stay as the record of what happened.

### 2.5 Verification (step 5)
1. The snapshot is sealed and pinned to the approved commit, with D2 verification stored.
2. The dossier exists and every claim cites evidence spans in the sealed snapshot.
3. The run appears in the hub's Operations view, linked to its programme, with its stage history.
4. Any finding is labelled "unreviewed" until B-M3 exists, and is not described as confirmed.

## 3. Approvals needed, in order (each separately)
| # | action | kind |
|---|---|---|
| P1 | the read-only query above, run by the owner (this session cannot reach Fly's private network) | read only |
| P2 | release: promote 0034; ship exactly applied migrations + 0034; `WORKER_API_ENABLED=true` on the private listener | migration + deploy |
| P3 | create `agentsmith-worker` app; dummy-secret check (W1, W2) | infrastructure |
| P4 | record the proposal decision for the named repository and commit; create the run | approval record |
| P5 | mint the token; start the one worker machine (W4, W5) | worker activation |
| P6 | verify; clean up (W6) | — |
