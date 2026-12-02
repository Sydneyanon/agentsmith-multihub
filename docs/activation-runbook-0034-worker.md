# Activation runbook: 0034/0035, the private worker endpoint and the first controlled run (PREPARED; nothing here has been run)

Every step below needs its **own explicit owner approval**. None is authorised by the merge of the code (PR #27) or by this document.
Commands are as recorded in `docs/a42-release-runbook.md`, `docs/security/worker-app-deployment.md` and the code; `<…>` are filled in
at approval time.

## Preconditions (before step A1)
- The offline dress rehearsal of the whole chain has passed (`docs/research-runs/rehearsal-1/`).
- The owner has an Ed25519 signing key whose private half never reaches the API, the database, a worker or this repository
  (`docs/approval-signing-options.md`). Its **public** key is known.
- P1 output received; P4 pin produced (`pin-commit-main.js`) for the exact target; target and boundaries approved
  (`docs/operational-recovery-first-investigation.md` §2).

| # | Step | Command / action | Verify | Rollback |
|---|---|---|---|---|
| A1 | **Release image shipping 0034/0035** | On main: `npm run verify` (disposable Postgres) → `HUB_RELEASE_PLAN=deploy/next-release.json scripts/hub-image.sh build` → `… verify` (smoke) → `… push` | verify all PASS; smoke 41/41; pushed config digest equals the tested one; `build-info.json` lists 0034/0035 shipped, 0008 excluded | none needed (nothing deployed) |
| A2 | **Apply 0034 and 0035** | One-off machine, no credential leaves Fly: `fly machine run <A1 image> --app agentsmith-hub --region syd --rm --restart no -e MIGRATE_CONFIRM_REMOTE_HOST=<db host> --entrypoint sh -- -c 'DIRECT_DATABASE_URL="$DATABASE_URL" exec node dist/scripts/migrate.js'` | Output is exactly `Applied 0034_research_approvals.sql` then `Applied 0035_research_approval_signatures.sql`, exit 0 | `db/rollbacks/0035_…` then `0034_…` (drops approval history; export first) |
| A3 | **Deploy the API on the A1 image** | `fly deploy --config fly.hub.toml --app agentsmith-hub --image <A1 digest> --ha=false` (watchdog stays on; `WORKER_API_ENABLED` still unset) | health 200; engine status: 0034/0035 applied, none missing; `GET /v1/research/proposals` reports `installed: true`; collector runs unaffected | redeploy the previous image (`sha256:36f55c52…`); the tables stay (additive) |
| A4 | **No unapproved research runs** | `node dist/apps/api/src/approvals/unapproved-runs-main.js` on a one-off machine (read-only list) | `unapproved_unfinished_runs: 0` (no research run has ever existed in production) | — |
| A5 | **Worker app + dummy-secret check** (W1, W2) | `fly apps create agentsmith-worker --org <org>`; a throwaway machine with a **dummy** file secret reports only *whether* the value appears in `/proc/1/environ`, `/proc/self/environ` or the machine config; then destroy it and unset the dummy | the dummy appears in none; if it does, stop (the worker would fail closed anyway) | `fly apps destroy agentsmith-worker` |
| A6 | **Set the worker's public key** | add `WORKER_APPROVAL_PUBLIC_KEY = "<owner public key>"` to `fly.worker.toml` (public, not a secret); optionally `APPROVAL_PUBLIC_KEY` on the API (second layer) | config review: key equals the owner's; `NODE_ENV=production` | remove the line |
| A7 | **Enable the private worker listener** | `fly.hub.toml`: `WORKER_API_ENABLED="true"`, `WORKER_API_HOST="fly-local-6pn"`, `WORKER_API_PORT="8081"` (no `[[services]]` entry); deploy the API | log line "internal worker API listening on the private listener only"; from the public hostname `/internal/worker/v1/claim` still answers like an unknown path | remove the three lines; redeploy |
| A8 | **The one run** | (a) proposal for the P4-pinned commit; (b) `GET /v1/research/approvals/:id/statement` → owner signs offline → `POST …/signature`; (c) targeted `promote-main --programme <key> --repository <repo> --commit <sha> --approval <decision id> --structural --max 1`; (d) `worker-token-main.js mint --run <run> --ttl-hours 6 --by <owner>` piped into the worker app's file secret (never displayed); (e) `fly machine run <A1 image> --app agentsmith-worker --region syd --restart no --file-secret … --env WORKER_ONLY_RUN_ID=<run> --env WORKER_EXIT_WHEN_RUN_DONE=true -- dist/apps/api/src/worker-main.js` | worker exit 0; run completed; snapshot sealed at the pinned commit with GitHub verification stored; dossier built; run visible in the hub's Operations view; worker made no request except to the API and GitHub | stop conditions in `docs/operational-recovery-first-investigation.md` §2.3 |
| A9 | **Clean-up** (W6) | revoke the token (`POST /v1/research/worker-tokens/:id/revoke`), unset the secret, destroy the worker machine | `fly machine list -a agentsmith-worker` empty | — |

**Cost:** the worker machine exists only for the run (minutes); no new always-on machine. **Not in this runbook:** scheduled bridge,
enrichment or monitor; more than one run; any submission (owner only).
