# PR #81: merge recommendation (prepared 2026-12-04; not merged)

**Recommendation: merge PR #81 into `main` as a fast-forward or merge commit, on the owner's word. Do not squash.**

Why not squash: `deploy/release.json` names commit `6f6aefc` as the approved, deployed release. A squash would put that code on `main` under a different hash, and `scripts/release-check.ts` and the release record would then point at a commit that is not on `main`.

## What it is

| | |
|---|---|
| Branch | `claude/hub-live-refresh-1796401097` |
| Base | `main` @ `987e4e2`, which is still current `main`, so no rebase is needed |
| Commits | `6f6aefc` Hub: live refresh on every page; keep source failures visible; flag a missed enrichment pass<br>`28cba83` Release: record candidate and owner approval for 6f6aefc |
| GitHub | open, not draft, `mergeable: true` (`mergeable_state: unstable` only because the Actions checks fail in about 3 s; Actions does not run on this account, and `main` @ 987e4e2 shows the same three failures) |
| Already live | Yes. The production API image `sha256:6857ff4e…c651d8` was built from `6f6aefc`. All 280 compiled files in that image are byte-identical to a fresh build of `6f6aefc`. Merging changes nothing in production. It brings `main` into line with what runs. |

## The production diff (`git diff 987e4e2 28cba83`: 21 files, +555 / −112)

**API, read-only queries; no migration, no write path, no schedule or setting change:**

- `apps/api/src/bounties/queries.ts` (+22/−5):
  - `health()` adds `last_attempt`, the last check that actually tried the source (fetched, empty or failed), so later "not due" skips cannot hide a failure.
  - `publicFeed()` reports `last_outcome` from that attempt, plus `last_attempt_at` and `failing`. It carries no error text.
  - `enrichmentMetrics()` adds `last_mapping_checked_at` and `overdue` (older than 26 h, constant `ENRICH_OVERDUE_HOURS`). This is labelled as a prompt to look at the logs, not as proof of failure.
- `apps/api/src/operations-api.ts` (6 lines): the source component reads the last real attempt, with the same filter, and its wording changes from "last check" to "last attempt".

**Web, client only:**

- `apps/web/src/live.ts` (+90): a shared 15 s refresh with a Live/Stale line.
- These views use it: view-home, view-review, view-bounties, view-bounty-board, view-investigations, view-activity, view-engines, view-projects, view-proposals, and public-bounties.
- Two CSS lines.

**Tests:**

- `apps/web/test/live-refresh.test.ts` (new, 246 lines);
- `apps/web/test/engines.test.ts`;
- `bounties.integration.test.ts` (+16: the last attempt stays visible after skips);
- `enrichment-metrics.integration.test.ts` (+9: overdue flag).

**Records:**

- `deploy/release.json`: candidate and approved set to `6f6aefc` / `sha256:6857ff4e…`; previous API set to `f1187c9`; collector and enrich unchanged.
- `docs/source-access-decisions.md`: the 2026-12-04 Sherlock note.

Not touched: migrations, the runtime grants, the collector, bounty-enrich, the autopilot (it stays stopped and switched off), and the Sherlock adapter.

## Test results

All runs were on `6f6aefc` / `28cba83`, local, against a disposable Postgres 16, with no production credentials:

| Check | Result |
|---|---|
| typecheck | pass |
| unit | 2,018 passed, 0 failed |
| integration, owner and restricted runtime role | 665 passed, 1 failed |
| build | pass |
| container smoke | 41/41 |
| phone (390 px) and desktop screenshots | no overflow |

The one integration failure is the worker-loop test. It fails because its kill query skips superuser logins. That is a test defect, not a code defect, and has been present since `e3c1739` (26 Nov). It is unrelated to this PR, and it fails the same way on `main`. It is fixed separately, without weakening the test, on `claude/worker-loop-test-1796410000` @ `7e8d497`.

## Interaction with the branches prepared today

| Branch | Merge with PR #81 |
|---|---|
| `claude/autopilot-cap-starts-1796410100` (`bd3151b`) | `git merge-tree`: clean |
| `claude/worker-loop-test-1796410000` (`7e8d497`) | clean |
| `claude/sherlock-app-collector-1796410200` | Both edit `bounties.integration.test.ts`, in different tests. Merge PR #81 first, then re-run that suite on the Sherlock branch. The Sherlock branch also corrects the PR #81 note "app.sherlock.xyz does not resolve": it resolves now, and its access was checked (`docs/sherlock-collector.md`). |

## Owner decision

- **Yes:** merge PR #81 (merge commit or fast-forward). There is no deploy step, because production already runs `6f6aefc`.
- **No:** leave it open. `main` then stays behind production by these two commits, and `release-check` still passes because it compares production with `deploy/release.json` on whichever ref it is run from.
