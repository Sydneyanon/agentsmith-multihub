# Rehearsal 1: offline dress rehearsal of the first controlled investigation (2026-12-02)

**Result: PASS.** The whole production path of the first investigation ran end to end, offline, on a throwaway database, with the real
compiled entry points under `NODE_ENV=production`. Every safety check it asserts held (15 of 15). One defect was found, in the hub's
Operations view, and fixed with a test (plus one timing-flaky test, already flaky on main, given a longer timeout). Production was not touched: no `fly` command, no production database, no secret.

- Script: `scripts/first-investigation-rehearsal.ts` (not in CI). Run: `npm run build`, then
  `REHEARSAL_ADMIN_DATABASE_URL=postgres://<role>:<pw>@127.0.0.1:5433/postgres npx tsx scripts/first-investigation-rehearsal.ts`
  (root needed, see "How it stays offline"; the shell must hold no `DATABASE_URL`, `FLY_*` token, `GITHUB_TOKEN` or `API_BEARER_TOKEN`:
  the script refuses to start otherwise, and it did refuse once here because the session had a `FLY_API_TOKEN`; it was run with `env -i`).
- Code under test: commit `b71d279` (recorded in `evidence.json` as `git_commit`; `working_tree_changes_outside_evidence: []`).
- Database: `agentsmith_test_8aa0d044353f` on the disposable 5433 cluster, created and dropped by the script. Postgres was not restarted
  during the run (`pg_postmaster_start_time` unchanged), so the run is valid.
- Evidence: `evidence.json` (every step, command, exit code, timing, key outputs, assertions, per-engine accounting), `console.log`,
  `dossier.json` / `dossier.md`, `engines/` (examined files and functions, dossier entries, Weirdness side run), `screenshots/`.
  No token or private key appears in any of them (checked by search for the token prefix and key headers).

## What ran (31 steps, 19.5 s)

| # | step | entry point (as an operator would use it) | exit | key output |
|---|---|---|---|---|
| 1 | private network namespace | `unshare --net --mount`; `lo` + one alias; private `/etc/hosts` | 0 | only interface `lo`; connect to 1.1.1.1:443 refused (`ENETUNREACH`) |
| 2 | migrations | `node dist/scripts/migrate.js` (`npm run db:migrate`) | 0 | all of `db/migrations`, 0034 and 0035 included |
| 3 | API | `node dist/apps/api/src/server.js` (`npm start`), `WORKER_API_ENABLED=true`, `WORKER_API_HOST=fly-local-6pn`, port 8081 | ready | private listener logged; public `POST /internal/worker/v1/claim` -> 404 |
| 4 | owner enables the Sherlock source | `POST /v1/bounties/sources/sherlock/enable` | 200 | |
| 5 | **discovery record** | `node dist/apps/api/src/bounties/collect-main.js --sources sherlock --force` | 0 | programme `sherlock:9901` (`24aeb15f-…`), `official_confirmed`, tier **eligible** |
| 6 | **verified repository mapping** | `node dist/apps/api/src/bounties/enrich-main.js --max 5` | 0 | `acme/rehearsal-vault`: `official_documentation`, `high`, `official_page`, GitHub id 4242 |
| 7 | proposal (no run) | `POST /v1/research/proposals/generate` | 200 | 2 proposals; `workflow_runs` = 0 |
| 8–9 | **P4 pin** | `node dist/apps/api/src/approvals/pin-commit-main.js --repository acme/rehearsal-vault --repository-id 4242` | 0 | commit `d29c288638ebee10d330912515f5d98cb1bf1404`, tree `880801ac…` (decoy pinned too) |
| 10 | NEGATIVE: run without approval | `promote-main.js --programme … --commit … --structural` (no `--approval`) | **1** | `approval_required`; no run |
| 11 | NEGATIVE: owner-role INSERT of an unapproved run | library: `pg` client as the DB owner (simulates a compromised API) | refused | 0034 deferred trigger: `research approval refused (approval_required)` |
| 12 | **owner decision**, exact commit + official scope | `POST /v1/research/proposals/:id/decision` | 201 | decision `52bfab87-4d9c-4f6d-a3bf-04b7f89de364` |
| 14–15 | throwaway keys | `node dist/apps/api/src/approvals/sign-main.js keygen --private-key-out <tmp>` | 0 | owner public key printed; private key file 0600 in a temp dir, deleted at the end, never committed |
| 16–18 | **owner signature** | `GET …/statement` -> `sign-main.js sign` -> `POST …/signature` | 0/201 | signed statement sha256 `2f00557dcca7608d837d53b6fb2cf3ec96138c2c83d52858ddbfdb16bc7c72fb` |
| 19–21 | decoy approval signed with a DIFFERENT key | same commands | 0/201 | for the mismatched-signature check |
| 22 | **targeted run creation** | `promote-main.js --programme sherlock:9901 --repository acme/rehearsal-vault --commit d29c288… --scope-paths … --scope-evidence … --scope-evidence-sha256 … --approval <decision> --structural --max 1` | 0 | run `0653c8e1-a132-4276-9c00-1c8ce329c276`: acquire, analyze, challenge, dossier |
| 24–25 | **run-scoped token** | `node dist/apps/api/src/worker-token-main.js mint --run <run> --ttl-hours 6 --by …`, stdout into a new 0600 file | 0 | token id `55104280-85f5-4aec-b142-ec8e74e257fb` (the token itself never left the file) |
| 26 | NEGATIVE: worker without public key | `node dist/apps/api/src/worker-main.js` | **64** | no connection attempted at all; 0 audited calls for the token |
| 27 | NEGATIVE: approval signed by another key | `worker-main.js` on the decoy run | **79** | `approval_unknown_key`; 0 GitHub requests for the decoy; step failed, not retryable; run failed; no snapshot |
| 28 | **the investigation** | `node dist/apps/api/src/worker-main.js`, remote mode (env below) | 0 | 4/4 steps succeeded in 1.9 s; worker exited by itself when the run ended |
| 29 | **Operations view** | Playwright (chromium) -> `http://hub.agentsmithdesk.xyz:8080/hub/#/operations?run=<run>` with the operator token | 0 | `screenshots/` |
| 30 | W6 clean-up | `worker-token-main.js revoke --token-id …` | 0 | revoked |
| 31 | SIDE RUN (not production) | Weirdness v0, see the engine table | 0 | |

The worker's environment was exactly: `NODE_ENV=production`, `WORKER_STORE=api`, `WORKER_API_URL=http://agentsmith-hub.internal:8081`
(as `fly.worker.toml`), `WORKER_API_TOKEN_FILE`, `WORKER_APPROVAL_PUBLIC_KEY`, `WORKER_ONLY_RUN_ID`, `WORKER_EXIT_WHEN_RUN_DONE=true`,
`STRUCTURAL_ANALYSIS_ENABLED=true`, plus `PATH`, `HOME`, `LOG_LEVEL` and `NODE_EXTRA_CA_CERTS` (deviation 3). No database URL of any kind.

## What was proven (each asserted by the script; `evidence.json` `assertions`)
1. Nothing in the rehearsal could reach the internet: the namespace has only `lo` and no route out.
2. Migrations 0034 and 0035 apply with the real runner; the API serves the worker API only on its private listener.
3. The discovered programme is eligible and the repository is a verified, high-confidence mapping, both produced by the production collectors.
4. Proposing creates no run; a targeted promotion without `--approval` is refused; even the database owner cannot commit an unapproved
   `repository_research` run (0034's deferred trigger).
5. The P4 pin is the exact commit served; the owner's offline signature over that commit is recorded and verified by the worker before
   **every** step (4 audited `run_signature` reads for 4 steps).
6. The worker refuses to start without the public key (exit 64, no request) and refuses an approval signed by another key (exit 79,
   nothing fetched, run failed, no snapshot).
7. The worker made requests only to the API's private listener (`agentsmith-hub.internal:8081`) and to the GitHub stand-in
   (`api.github.com`, `codeload.github.com`): 11 connections, 0 others, DNS lookups only for those three names (instrumented with a
   preload that logs every socket connect and DNS lookup in the worker process).
8. The snapshot is sealed at the approved commit, with the API's own D2 verification stored (5/5 files matched, resolved commit = pin).
9. The dossier exists (18 entries, coverage COMPLETE: 5 Solidity files, 6 contracts, 42 functions) and every entry cites hash-verified
   evidence spans; 9 entries are labelled in scope (the 3 in-scope paths), 9 out of scope. Verdicts: 15 corroborated (same family), 2 weakened, 1 open. No model was called.
10. The run is visible in the Operations view, linked to its programme and scope (`scope sherlock:9901: 3 paths`), with its stage history;
    the refused decoy run shows its refusal reason.
11. Worker API audit: 36 calls accepted, 1 refused (`claim` / `run_terminal`: the worker asking for work after the run ended, which is how
    it learns to stop). No snapshot was written for any other run.

## What was NOT proven
- **Real GitHub.** GitHub was a local TLS stand-in (real git objects from `eval/dev/contracts`, real `tarball` -> `codeload` redirect),
  not api.github.com: rate limits, real latency, large archives and GitHub's own error shapes were not exercised. Unauthenticated.
- **Real Sherlock.** The programme listing and page were synthetic (`sherlock:9901`, "Rehearsal Vault"), in Sherlock's page format.
- **Fly networking.** No 6PN, no `fly-local-6pn` binding, no `.internal` DNS, no Fly proxy/TLS edge, no `HUB_ALLOWED_HOSTS` behind
  Fly's edge (the hub was served over plain http on 8080 inside the namespace). Gate 3's public-hostname probe is NOT done.
- **W2 (token delivery on Fly).** The token went into a local 0600 file; Fly `--file-secret` behaviour remains unverified.
- **Real phone/owner signing and key custody.** The keys were throwaway keys made by the real CLI on this machine.
- **Managed Postgres.** Local Postgres 16 with `DATABASE_SSL_VERIFY=false`; MPG auto-pause, the owner-role exception and GRANT limits
  were not exercised. The 0034/0035 release itself is not proven deployable on MPG.
- **A real target.** The fixture has 5 small contracts and no submodules, so dependency resolution, limits and scale were not exercised.
- **Human review / B-M3.** There is still no API to record a verdict; nothing here is a confirmed finding.

## Deviations from the production procedure
1. **Offline network.** Everything ran in a private network namespace; `/etc/hosts` there maps `api.github.com`, `codeload.github.com`,
   `github.com`, `audits.sherlock.xyz` to one public-looking address on the namespace's own `lo` (the SSRF guard refuses loopback,
   by design, so a public address was needed), and `agentsmith-hub.internal`, `fly-local-6pn`, `hub.agentsmithdesk.xyz` to 127.0.0.1.
   No code path or test seam was changed or enabled for this.
2. **Postgres bridge.** The only connection leaving the namespace is the database: a unix-socket bridge to 127.0.0.1:5433.
3. **Trust.** `NODE_EXTRA_CA_CERTS` points every process at a throwaway CA (2-day validity, deleted at the end) for the TLS stand-ins.
4. **Instrumentation.** API, worker and pin processes ran with `node --import <probe>` that logs socket connects and DNS lookups.
5. **API settings.** `HUB_DATA_KIND=test` (not `production`); `BOUNTY_COLLECTION_WATCHDOG=false` (production: `true`; the watchdog would
   have tried the community board, which is unreachable here); `HOST=0.0.0.0`, `PORT=8080` as `fly.hub.toml`.
6. **TLS to Postgres** not verified (`DATABASE_SSL_VERIFY=false`; production uses MPG's certificate).
7. **Library calls instead of operator commands:** (a) the negative owner-role INSERT (no operator command does this; it stands for a
   compromised API); (b) the Weirdness side run (no production entry point exists). Everything else used the production CLI or API route.
8. **Two runs, not one.** A second (decoy) run was approved, signed with another key and created, only to prove the exit-79 refusal.
9. **Scope evidence.** The scope's evidence hash is the sha256 of the synthetic programme page as served.
10. **Programme page and decision** were made the same minute; real proposals and approvals have hours or days in between (TTLs not exercised).

## Defect found and fixed
**Operations view misdescribed a finished run** (`apps/api/src/operations-api.ts`; test
`apps/api/src/integration/operations-terminal-run.integration.test.ts`, 2 of its 3 cases failed before the fix and pass after):
- a FAILED run named a never-to-run queued step as its "current step" (the decoy showed "current step analyze_structure (queued)");
  it now says "3 step(s) never ran (the run ended)";
- every successful remote run ends with one refused claim (`run_terminal`, the worker's normal stop signal); the view explained it as
  "bad token, schema or foreign step". It is still counted, and now explained as what it is. Other refusals keep the fault wording.

## Procedure / code gaps found (reported, not changed: each needs an owner decision)
1. **Dependency resolution cannot be produced by the documented command.** `docs/operational-recovery-first-investigation.md:102` lists
   "dependency resolution" as a stage of the first run, but the bridge never requests it (`apps/api/src/bounties/promote.ts:190` passes no
   `dependencies` option; `promote-main.js` has no flag), the decision must approve `stages.dependencies`, and the worker would need
   `DEPENDENCY_ACQUISITION_ENABLED` (line 103 says "nothing else enabled"). This run's dossier says dependencies `not_requested`. A real
   target with `lib/` submodules would therefore get unresolved imports (PARTIAL coverage). Decide: drop the stage from the plan, or add
   the flag (approving it approves fetching every pinned submodule transitively, R3).
2. **`WORKER_ONLY_RUN_ID` and `WORKER_EXIT_WHEN_RUN_DONE` do nothing in remote mode** (read only by `worker-settings.ts` for the direct
   worker; no reference in `worker-remote*.ts`). The remote worker is scoped by its run-bound token and exits on `run_terminal`, which
   is what happened here; `docs/operational-recovery-first-investigation.md:21` attributes the exit to these variables.
3. **The decision's scope text contradicts its own scope.** The proposal's `scope.statement` ("no official in-scope path list is recorded")
   and `in_scope_paths: null` stay in the decision next to the approved `bounty_scope` with 3 paths (see `evidence.json` `run.approval`).
4. **Engine badge.** The hub showed "Engine: needs attention" because the decoy step failed (expected here); in production a deliberate
   refusal would raise the same badge for 24 h.
5. **Stage times** show "0 s" for stages of 60–320 ms (rounded down; cosmetic).

## Per-engine accounting (from this run's records only)
Run `0653c8e1-…` (production-configured). "Family" is the analysis family of `analysis_identities` (0016). Files: `engines/`.

| engine | (1) invoked | (2) executed | (3) examined | (4) outcome | (5) findings | (6) evidence | (7) in dossier | (8) independent corroboration | (9) blocker / gap | maturity |
|---|---|---|---|---|---|---|---|---|---|---|
| **Structural analysis** (`solidity-structural-specialists@1`) | yes: step `analyze_structure` | yes, by the API (D3: `derived_by: api`; the worker computed nothing) | 5 files, 6 contracts, 42 functions, 25 call edges (`engines/structural-examined.json`) | completed, 0 problems | 18 hypotheses (5 reentrancy, 6 access-control, 2 delegatecall, 2 unchecked-call, 1 initializer, 1 selfdestruct, 1 tx-origin; ids in `evidence.json` `engine_accounting_run.structural`) | 25 hash-verified evidence spans; protocol model `f4962af1…`, shared model `0ae58eed…` | yes: all 18 entries (`dossier.json` `entries`, generator `solidity-structural-specialists@1`) | **no**: no other generator ran (`multi_engine: 0`, `cross_family: 0` on every entry) | none for this run | built, tested, integrated, ran |
| **Independent challenge** (`challenge_leads`: execution validators) | yes: step `challenge_leads` | yes, by the API (validators re-run server-side) | the 18 leads' functions | completed, `unresolved: []` | 23 evaluations: 15 supports, 2 weakens (reentrancy refuted in `Bank.withdrawBad`, `Bank.withdrawHelper`), 6 inconclusive (abstentions with reasons, e.g. `no-independent-validator`) | `hypothesis_evaluations` rows (23), rationale per evaluation | yes: `entries[].evaluations`, `validators`, `assessment` | **same family only** (`agentsmith-solidity-parser`): 15 "corroborated_same_family", not independent | no cross-family validator in the plan; `specialist_challenge` (attended) and `independent_challenge` (intake) not invoked | built, tested, integrated, ran |
| **Slither** | no: 0 `slither_scan` steps | no | nothing | not invoked | none | none | no | n/a | not in the first-run plan (`docs/operational-recovery-first-investigation.md:102`, "Off"); the bridge cannot request it (`promote.ts:190` passes no `slitherScan`); needs approval stage `slither_scan`, `SLITHER_SCAN_ENABLED=true` and pinned binaries or tools image (`analysis/solidity/slither-step.ts:33-35`); `slither`/`solc` absent here | built, tested (`integration/slither-research`), integrated as an optional stage; not runnable here |
| **APEX (shadow)** | no: 0 `apex_shadow` steps | no | nothing | not invoked | none | none | no (and it never would be evidence: `analysis/solidity/findings.ts:142`, "measurement only") | n/a | hard-coded to one approved target, `scroll-tech/usx-contracts@9e97256…` (`apex/shadow-target.ts:19-22`, enforced at `:153-158`); not in the first-run plan (line 102) | built, tested (`integration/apex-shadow`), integrated only for that target |
| **Foundry** (`foundry-forge`, family `evm-execution`) | no: 0 `foundry_validate` steps | no | nothing | not invoked | none | none | no | n/a | an engine-loop/attended step (`engine/steps.ts:25`), not a research step key (`worker-api.ts:56`), so the remote worker never claims it, and the production direct worker refuses it (`worker-runtime.ts:1037`); needs the verified tools image (`forge`/`anvil` absent here); not in the plan (line 102) | built, tested (`integration/engine-reproduction`), not integrated into the research run |
| **Weirdness v0** (`weirdness-rules@0`, family `weirdness-anomaly`) | no in the production run (0 steps) | no | nothing | not invoked | none | none | no | n/a | not in any production step plan: appended only by `appendWeirdness` (`engine/weirdness/steps.ts:33`), called only from `scripts/local-research-demo.ts:249`; its identity row is a DRAFT (`db/drafts/w0-weirdness-identity`, not in `db/migrations`); the dossier never counts its support (`findings.ts:325`) | built, unit-tested (`rules.test.ts`, `rederive.test.ts`), preregistered; development only |

**Weirdness SIDE RUN** (clearly separate; `engines/weirdness-side-run.json`; after every production result above was recorded, the draft
identity row was applied to the throwaway database and the two Weirdness steps were appended to the finished run and executed in
process, in direct mode, as `scripts/local-research-demo.ts --weirdness` does):
- executed: yes; considered W1 17, W2 30, W3 5, W4 1, W5a 7, W5b 1 candidates; produced **5 questions** (4 × W1 guard gap:
  `Config.setFeeOpen`, `Config.setOracleOpen`, `Config.addMinter`, `ModArg.setOtherWrongArg`; 1 × W4 return outlier: `Misc.ignored`);
- challenge: 5 evaluations, all `supports` (execution validators, same parser substrate); Foundry: 0 of 5 attempted ("no verified tools
  image", `engine/weirdness/steps.ts:106`);
- dossier: entries 18 -> 23 (the 5 questions appear, labelled experimental); `multi_engine` stays 0;
- corroboration: **every one of the 5 questions sits on the same statement as a structural lead** (e.g. `189acd5f…` W1 `setFeeOpen` and
  structural access-control `4a037e20…`; full pairs in the side-run file). That is a different analysis family (`weirdness-anomaly` vs
  `agentsmith-solidity-parser`) agreeing on the same code, but the dossier deliberately does not count it (draft identity, experimental),
  so it is NOT independent corroboration in this system today. This side run is not part of the rehearsal's result.

## Verify
`npm run verify` on clean commit `427e749` against the disposable 5433 cluster (`TEST_DATABASE_URL` set only for that command; npm
forced offline with `npm_config_offline=true`; Docker build not attempted):

| suite | result | files | tests passed / skipped / failed |
|---|---|---|---|
| lockfile (`npm ci --dry-run`) | PASS | | |
| typecheck | PASS | | |
| unit tests | PASS | 127 passed, 1 skipped | 1645 / 22 / 0 |
| build | PASS | | |
| integration (real Postgres) | PASS | 71 passed, 1 skipped | 608 / 6 / 0 |
| integration as the restricted runtime role | PASS | 71 passed, 1 skipped | 608 / 6 / 0 |

The first verify (on `fc4166f`) failed one restricted-role test with a timeout:
`evaluator-independence-draft.integration.test.ts`, "applies on top of 0016 + T-144 …", which ran past vitest's 5 s default. It failed
the same way on `main` (`bd139a0`) in a separate worktree, so it was there before this branch, and it takes 3–3.6 s when run alone. `427e749` gives
that one test a 60 s timeout. Its assertions are unchanged.
