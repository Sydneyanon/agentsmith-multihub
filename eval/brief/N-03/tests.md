# N-03: test note (CLAUDE-BRIEF 2026-12-05)

## Environment

| | |
|---|---|
| Code under test | `claude/brief-p0` at 882c7a4 (Q-020 committed) plus the N-03 changes below (committed with this note), in a fresh worktree `git worktree add --detach <dir> 882c7a4` |
| Node | v22.23.5 (production image is `node:22-alpine`) and v24.23.0 (official linux-x64 tarball, run from `PATH`); both report OpenSSL 3.5.9 |
| npm, vitest | npm 10.9.9, vitest 3.2.7 |
| Lock | `package-lock.json` sha256 `218b804f5a7cab728368ce9e29fcfc680dce25976caa9a9b9dab22f10785a681`; node_modules installed with `npm ci` from that lock in the fresh worktree (`npm-ci.log`, exit 0; `npm ls --all` exit 0) |
| TZ | `Australia/Sydney` for every full-suite run below (Grok's host time zone; UTC hides the bug) |
| Host | Linux container, root, cgroups available, tools image present at `~/.cache/agentsmith-tools/image`, library store present |

## Commands

```
git worktree add --detach <dir> 882c7a4; cp <N-03 adapters.ts, bounties.test.ts> <dir>/apps/api/src/bounties/; cd <dir>; npm ci
TZ=Australia/Sydney npm test                                   # Node 22
PATH=<node-24>/bin:$PATH TZ=Australia/Sydney npm test           # Node 24, same worktree, run after the Node 22 run
```

Two files are rewritten by the test suite itself (`apps/api/src/engine/enforcement/at-enf/result.json`, `docs/research-runs/usx-vertical-slice/author-kit/EX01-BASELINE-PROOF.json`). They were restored with `git checkout` before and after each run, and are not part of any commit.

## Raw outputs (this folder)

| File | What |
|---|---|
| `unit-tz-sydney-node22.log` | before the fix, Node 22: 2 failed, 2189 passed, 26 skipped (2217). The failures are the HackenProof dates test (time zone) and the split guard (Q-020, not yet committed then) |
| `unit-fixed-tz-sydney-node22.log` | **reference.** After the fix, Node 22, clean `npm ci`: **2192 passed, 0 failed, 26 skipped (2218); 186 files passed, 1 skipped; exit 0** |
| `unit-fixed-tz-sydney-node24.log` | **reference.** After the fix, Node 24, clean `npm ci`: **1 failed, 2191 passed, 26 skipped (2218); exit 1**. The one failure is the Ed25519 premise (Finding 2) |
| `symlinked-modules-unit-fixed-tz-sydney-node{22,24}.log` | the same two runs at the same code, with `node_modules` symlinked from another worktree (not a clean `npm ci`). Identical counts. Kept as a cross-check |
| `npm-ci.log` | the `npm ci` output for the reference worktree |
| `CONTAMINATED-unit-fixed-tz-sydney-node22.log` | **invalid run, my error.** While it was running I appended a byte to `scripts/brain-cycle/experiments.ts` in the same worktree for the Q-020 failure check (`eval/brief/Q-020/`). Its 3 frozen-file failures show that changed hash (f8894250…, against the pinned d0ddce83…). Kept, not counted. The file was restored and its hash checked |
| `superseded-unit-fixed-tz-sydney-node24-without-Q020.log` | Node 24 run before Q-020 was committed: 2 failed (Ed25519 premise, split guard). Superseded by the run above |
| `ed25519/probe.mts`, `ed25519/probe-output.txt` | the Ed25519 probe and its output on both Node versions |

## Finding 1: `bounties.test.ts` depended on the host time zone (code bug, fixed)

- Cause: `isoDate` in `apps/api/src/bounties/adapters.ts` parsed a stated date such as `22 Oct 2026` with `Date.parse`, which reads a date-only string in the host's local zone. Under `Australia/Sydney` (UTC+11) local midnight is 13:00 UTC on the previous day, so `toISOString()` returned `2026-10-21`.
- Fix: parse a stated date as UTC first (`Date.parse(\`${v} UTC\`)`), and fall back to plain `Date.parse` only for strings that already carry a zone or offset. The result is the same date on every host.
- Test: a new test, "stated dates do not depend on the host's time zone (CLAUDE-BRIEF N-03)". It runs the checks under `UTC`, `Australia/Sydney`, `America/Los_Angeles` and `Pacific/Kiritimati`, then restores `TZ`. It covers day-month-year, month-day-year, ISO date, ISO with `Z`, ISO with `-05:00` (correctly the next UTC day) and an invalid date (null), plus the captured HackenProof dates. No existing assertion was changed or removed.
- Before and after: the HackenProof test fails under Sydney on the old code (`unit-tz-sydney-node22.log`) and passes on the new code (`unit-fixed-*`).

## Finding 2: the Ed25519 failure on Node 24 is an environment difference, not a code defect

- The failing line is the test's premise, `signed.test.ts:188`: `expect(verify(null, "any message", identityKey, R=identity‖s=0)).toBe(true)`. The line asserts that the platform's Ed25519 accepts the classic identity-key forgery, which is why our parser must refuse such keys.
- `ed25519/probe-output.txt`:
  - Node 22.23.5: the library accepts the identity-key forgery (`true`); our parser refuses 14 of 14 weak or non-canonical keys.
  - Node 24.23.0: the library rejects the forgery (`false`); our parser refuses 14 of 14 weak or non-canonical keys.
  - Both versions report the same OpenSSL (3.5.9), so the difference is in Node's own Ed25519 path, not the OpenSSL version string.
- So our code behaves the same on both versions: `parseApprovalPublicKey` and `weakPublicKeyReason` refuse every key in the list. Only the premise that "the platform would accept a forgery" is false on Node 24. Every other assertion in that test passes on Node 24 too: it stops at the premise line, so the remaining assertions were checked by the probe, not by the test.
- Production runs `node:22-alpine`, where the premise holds.
- Not done: I did not change the test. It is a guard test, and changing it is TSK's call under the brief. Proposal for TSK: make the premise conditional ("if the platform accepts the forgery, our parser must still refuse; if it rejects it, record that") while keeping every refusal assertion unconditional. Then the test means the same on both versions without weakening the guard.

## Finding 3: skip counts (26 here, 93 on Grok's run)

- Every skip in the suite is conditional on the host. The conditions: `skipIf(skipIntegration)` (no `TEST_DATABASE_URL`), no verified tools image, not root, no cgroup, no sandbox, no library store (`manifest.json`), `AGENTSMITH_SLITHER_BIN` / `AGENTSMITH_SOLC_BIN` unset.
- This host has the tools image, root, cgroups and the library store, and leaves 26 skipped (the integration-only tests, run separately with `TEST_DATABASE_URL`).
- I do not have Grok's log, so I have not shown which of these conditions account for the other 67. The likely cause is no tools image, no library store or not root on Grok's host, but that is unverified. Grok's 3 failures match the three found here: the time-zone bug (fixed), the Node 24 premise (environment) and the split guard (Q-020, now committed).

## Not done

- Integration suite (`REQUIRE_INTEGRATION=1`, Postgres) was not part of N-03. N-04 ran the cap integration tests (`eval/brief/N-04/`).
- No test was skipped, weakened or edited, apart from the added time-zone test.
