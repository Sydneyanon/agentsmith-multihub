# Collector resilience: proposal (2026-12-02; option A built, OFF by default; enabling it needs owner approval)

## What happened
- The collector is one scheduled Fly machine (hourly). From 07:44 to 09:44 UTC on 2026-12-02 its scheduled starts were refused by Fly
  ("governor policy blocked start: hard gate failed: mem_overcommit_exceeded"): the physical host was out of memory.
- The failure happened **before any of our code ran**, so nothing was logged by the collector and nothing alerted. It was found by
  noticing that every source's last-success time had stopped at 06:45.
- Recovery: an owner-approved clone of the machine (`8ed972ea15d178`) landed on a host with memory and collected at 10:21.

## What already protects us
- **No duplicate collections:** `runCollection` takes a Postgres advisory lock (`pg_try_advisory_lock`); a second concurrent run
  returns `already_running` and does nothing. Runs that died mid-way are marked failed after an hour.
- **Per-source cadence and back-off:** a run only fetches sources that are due, so extra runs are cheap and harmless.

## What is missing
1. **Detection.** Nothing notices a missed or failed scheduled run. Machine health is not evidence: a stopped scheduled machine looks
   the same whether its last start ran or was refused.
2. **Automatic recovery.** One machine on one host; when the host refuses it, collection stops until a human acts.

## Proposal
**A. Watchdog in the API (recommended first; $0, no new machine).** The API machine is always on (`min_machines_running = 1`). Add a
small in-process timer (every 15 minutes) that reads `bounty_collection_runs`: if no run has *finished* in the last 90 minutes, the API
runs one collection itself, under the same advisory lock (so it can never overlap the scheduled machine), and records the run with
trigger `watchdog`. Effect: a refused, crashed or missing collector machine costs at most ~90 minutes of freshness, not hours.
Guardrails: off by default behind a setting; at most one watchdog run per 90 minutes; it never runs when the lock is held; it uses the
same sources, cadence and policies as the scheduled collector (no new source, no forced fetch).

**B. Visible staleness (with A; $0).** Expose "last finished collection" and "overdue" on the hub (Operations and Bounties views) and on
`/health/ready` as a non-fatal detail, so an overdue collection is visible at a glance. Verification of collection health is always the
record of finished runs and advancing per-source `last_success_at`, never machine state.

**C. Standby collector on a second host (optional; needs approval).** A second scheduled machine offset by 30 minutes. The advisory lock
and source cadence make concurrent or extra runs harmless. Cost: a scheduled machine is billed only while it runs (about a minute an
hour), so roughly double today's small collector run-time cost. Only worth it if A is not enough.

**D. Alerting (needs a channel; owner decision).** There is no paging or e-mail channel configured. Options: a push notification or
e-mail when the watchdog fires or collection is overdue for more than 3 hours.

## Recommendation
Build **A + B** (no cost, no new infrastructure, testable on disposable Postgres: a test that simulates a missed run and asserts exactly
one watchdog collection, none while the lock is held, none when a recent run exists). Decide on **C** and **D** later.

## Status (2026-12-02, later the same day)
- **A second incident confirmed the need:** the replacement machine's 13:20 scheduled start was refused the same way
  ("governor policy blocked start"), on a different host. A manual start at 13:56 succeeded and fetched all three active sources.
  Fly's Sydney capacity is intermittently overcommitted; moving machines does not prevent recurrence.
- **Option A is implemented** (`apps/api/src/bounties/watchdog.ts`, wired in `server.ts`), **off unless `BOUNTY_COLLECTION_WATCHDOG=true`**.
  Settings: `BOUNTY_COLLECTION_WATCHDOG_INTERVAL_SECONDS` (default 900, minimum 60) and `BOUNTY_COLLECTION_WATCHDOG_STALE_MINUTES`
  (default 90, minimum 30). Tests: `integration/collection-watchdog` (7, owner and restricted modes; no network); mutation spec
  `scripts/mutations/collection-watchdog.json` 9/9 killed.
- **To turn it on** (owner decision): an API release containing it, plus `BOUNTY_COLLECTION_WATCHDOG=true` in `fly.hub.toml`. No new
  machine and no new cost; the API machine is already always on. Verification after enabling: a watchdog run appears in
  `bounty_collection_runs` (started_by `api-watchdog`) only when the scheduled collector has been silent for 90 minutes.
