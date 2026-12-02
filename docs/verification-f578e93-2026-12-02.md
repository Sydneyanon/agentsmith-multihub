# Verification and release: main `f578e93` (2026-12-02; API deployed, collector pending)

Local session run. It is not independent CI and not evidence of a deployment. Nothing in production was changed.

## 1. GitHub Actions run 46838846708 (merge commit on main)
- Run created 08:10:14Z, completed 08:10:18Z; workflow `.github/workflows/ci.yml`; event `push`; head `f578e93`.
- All three jobs: `steps: 0`, `runner_name: ""`. Each job's check-run annotation reads, verbatim:
  **"The job was not started because your account is locked due to a billing issue."**
- The same annotation is on all jobs of run 46838747113 (dev/research-readiness, 08:09Z) and run 46107178458 (2026-11-28).
- Cause: the account's Actions billing lock. No runner was allocated and no workflow step ran. It is not a code or workflow-definition
  failure. This matches the existing records ("CI cannot run (GitHub Actions billing)", `hub-production-plan.md`; "no CI (GitHub
  Actions unavailable)", `ROADMAP.md`). Those records stand; this run confirms they are still true on 2026-12-02. Not re-run.

## 2. Local verification of `f578e93ff9e6ca8d2fcaa98552f74c8ec0a93775`
Environment: clean detached worktree at that commit; Node v22.23.5 (`engines: >=22`); `npm ci` from the committed lockfile; Postgres
16.15 on 127.0.0.1 only (disposable `agentsmith_test_<hex>` databases created and dropped by the tests); `DATABASE_URL` unset; no
production URL, credential or migration used.

`npm run verify` (exit 0, started 08:17:54Z):
| step | result |
|---|---|
| lockfile consistent (`npm ci --dry-run`) | PASS |
| typecheck | PASS |
| unit tests | PASS: 1611 passed, 22 skipped (1633); 124 files passed, 1 skipped |
| build | PASS |
| integration, owner role | PASS: 587 passed, 6 skipped (593); 66 files passed, 1 skipped |
| integration, restricted runtime role | PASS: 587 passed, 6 skipped (593) |

Skipped tests (environment-gated, **not** counted as passes): `engine/tools/sandbox.test.ts` (12), `integration/real-image-verified-compile`
(5), `engine/enforcement/at-enf` (2), `reproduction-templates` (4), `tools-c4` (3), `tools.test` (1), `slither-research` (1 per run).

### Security mutation checks (release-plan set, scratch worktree at the same commit)
| spec | result |
|---|---|
| auth-order | 7/7 killed |
| lockout-proxy | 8/9 killed; 1 **stale pattern** (see below) |
| db-roles | 10/11 killed; 1 **stale pattern** |
| image-minimisation | 12/12 killed |
| startup-guard | 5/5 killed |
| ci-workflow | 12/12 killed |
| independent-review | 22/24 killed; 2 **stale patterns** |
| SSRF | 31/31 killed |
| acquisition | 65/65 killed (0 survived, 0 invalid) |

The four stale patterns were never applied, so they are neither kills nor survivors. The protections still exist in changed form, and
each was re-tested with an adapted mutation (temporary specs outside the repository, same runner):
| original mutation | why stale | adapted mutation | result |
|---|---|---|---|
| public paths counted as failures (`auth.ts`) | option D (`b3c1744`) inserted the `delegated` check between the two expected lines | public path records a failure before `delegated` | KILLED (lockout suite) |
| PUBLIC keeps EXECUTE (`apply-runtime-grants.ts`) | blanket revoke became per-function (R1) | drop the per-function `REVOKE … FROM PUBLIC` | KILLED (db-roles suite) |
| PUBLIC table grants kept | blanket revoke became per-object (R1) | drop the per-object `REVOKE … FROM PUBLIC` | KILLED (independent-review suite) |
| group membership accepted | R1 now tolerates a membership only if proven read-only | disable the read-only refusal | **SURVIVED** the independent-review suite; **KILLED** by `integration/r1-runtime-role` (9 tests), which that spec's command does not include |

Follow-up (needs approval, test tooling only): update the four patterns in `scripts/mutations/{lockout-proxy,db-roles,independent-review}.json`
and add `integration/r1-runtime-role` to the independent-review command.

## 3. Release candidate (built, smoke-tested, NOT pushed, NOT approved, NOT deployed)
| item | value |
|---|---|
| source | `f578e93ff9e6ca8d2fcaa98552f74c8ec0a93775` (clean) |
| method | `HUB_RELEASE_PLAN=deploy/next-release.json scripts/hub-image.sh build` then `verify` (the established Docker-less route) |
| base | `node:22-alpine` linux/amd64 `sha256:12f54cafa58d0e96554ae05871e29663ff7241836377dc9a7916449b8adb062c` (unchanged; the tag still resolves to it) |
| layer diff_id | `0d8709dc8b26dc7d87ace26696552e6b70346e0064a74efbc74cce30a7210e1a` (3517 files; `app.tar.gz` sha256 `453a182c…`) |
| image digest | `sha256:1056613ee4ce223e3f7678fc718917bba1d5f0fe2d05d06fb707f18a92d6e6a3`, assembled locally with the push stage's exact `crane mutate` settings into a tarball; reproduced identically twice. Becomes the registry digest only once pushed, which needs approval |
| intended tag | `registry.fly.io/agentsmith-hub:hub-f578e93ff9e6` |
| smoke | **41 passed, 0 failed** (chroot as `node`, verified DB TLS with a throw-away CA, 401/200/421/429, CSP, no tests or dev code, collector run, GitHub token handling) |
| migrations shipped | 0001–0007, 0011–0017, 0049: **identical** to the approved image and to production's applied set. Excluded: 0008. Drafts removed (0034 is not shipped) |

**Genuine Docker cross-check (first one from a session).** `docker build` succeeded with two documented differences from the committed
Dockerfile: the base pinned by the same digest, and the proxy CA mounted as a BuildKit secret for `npm ci` (no CA file and no proxy
variable in the resulting image). Compared with the candidate layer, all 3082 files under `app/dist`, `app/node_modules` and the package
files are byte-identical; the only extra file is `dist/build-info.json`, written deliberately by `hub-image.sh`. **Not a release
artifact:** the plain Dockerfile copies all of `db/`, so that image ships `0008_discovery.sql` and `db/drafts/`, and the migration runner
would apply 0008. Releases must keep using the plan-filtered build.

### Differences from the approved release `5c12ebe` (41 commits)
- No change to `db/migrations`, `fly.hub.toml`, `Dockerfile`, `package.json` or `package-lock.json`.
- Runtime code changed only on paths the API and collector do not execute in the current configuration: worker and worker API
  (routes register only with `WORKER_API_ENABLED`, unset), engine compile/reproduction (worker-only), new draft migrations and their
  code (inert without the tables), the operator CLI `approvals/unapproved-runs-main.ts`, the runtime-grants script.
- Configuration and secrets: none required. Production holds `API_BEARER_TOKEN`, `DATABASE_URL`, `GITHUB_TOKEN`, `WORKER_DATABASE_URL`
  (names only; read 2026-12-02).
- Fleet impact: the API machine `2870320f99dd68` and the collector `8747e47a1501d8` would move to the new image; nothing else exists or
  would be created.
- Practical effect: the API and collector would behave as today. The release mainly aligns production with `main`.

### Rollback target
Approved image `registry.fly.io/agentsmith-hub@sha256:7fca9726513adf48526c741eceb66f7d5023dce1535125d6f442d87c9a3e7b63` (commit `5c12ebe`).
- API: `fly deploy --config fly.hub.toml --app agentsmith-hub --image registry.fly.io/agentsmith-hub@sha256:7fca9726513adf48526c741eceb66f7d5023dce1535125d6f442d87c9a3e7b63 --ha=false`
- Collector: `fly machine update 8747e47a1501d8 --app agentsmith-hub --image registry.fly.io/agentsmith-hub@sha256:7fca9726513adf48526c741eceb66f7d5023dce1535125d6f442d87c9a3e7b63`, then confirm the schedule (`hourly`), command and `DATABASE_CONNECT_TIMEOUT_MS` are unchanged.
- Database: no action (no migration in this release).

## 4. Production as read on 2026-12-02 (read-only `fly machine list`, `fly secrets list` names only)
`2870320f99dd68` (`late-meadow-8506`, API) started; `8747e47a1501d8` (`bounty-collector`, hourly) stopped between runs; both on
`7fca9726…`. No worker machine; `WORKER_API_ENABLED` not set.

## 5. Release (owner-approved 2026-12-02: API and collector only)
**Correction.** Section 3 said the locally assembled digest `sha256:1056613e…` would become the registry digest. It did not: the
registry stores an OCI manifest, while `crane digest --tarball` hashes a Docker-format manifest. The pushed image is
`sha256:49a030c1205e9943abdd24d8838391763a151720be195df75a4553c263f44918`. Its **content is the tested candidate**: config digest
`558e78803545df2763f7939a58225da818ede81f7831cb032aefceef9c739e45` is identical to the local tarball's (it fixes every layer diff_id and
runtime setting), and the app layer blob is the tested `app.tar.gz` (`453a182c…`). `hub-image.sh push` re-checked the pushed image
against the tested layer: architecture, OS, last layer, base + 1 layers, user, workdir, cmd, entrypoint, NODE_ENV and port all PASS.

**Before deployment:** production on `7fca9726…` (release 21), both machines; health 200; no `release_command` in `fly.hub.toml`; its
environment keys identical to the running machine's; the server never migrates (migrations run only via `db:migrate`).

**API: deployed.** `fly deploy --config fly.hub.toml --app agentsmith-hub --image …@sha256:49a030c1… --ha=false`. Machine
`2870320f99dd68` on `49a030c1…`, health check passing. Public checks: `/health/live`, `/health/ready` (postgres ok), `/hub/`, `/bounties/`,
`/public/bounties.json` 200 (568 programmes, 169 eligible); `/v1/research/overview` 401 without a token; another `Host` gets 421 except
`/health/*` (exempt by design, `host-guard.ts:29`). Logs: no errors; the existing warning "runtime role is not least-privilege" (owner
role, accepted Fly limitation). The DNS warning printed by `fly deploy` concerns `agentsmith-hub.fly.dev`, which this app refuses anyway.

**Collector: NOT deployed.** `fly machine update 8747e47a1501d8 --image …@sha256:49a030c1…` was refused three times with "could not
reserve resource for machine: insufficient memory available to fulfill request on the current host". Nothing changed: the machine
stays on `7fca9726…` with schedule `hourly`, its command and `DATABASE_CONNECT_TIMEOUT_MS=30000`. Retries continue on the same machine;
moving it to another host means creating a new machine, which needs owner approval.

**Rollback** (unchanged): API to `…@sha256:7fca9726513adf48526c741eceb66f7d5023dce1535125d6f442d87c9a3e7b63`; the image remains in the
registry (release 21).
