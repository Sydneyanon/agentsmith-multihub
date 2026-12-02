import type { Pool } from "pg";
import { runCollection, type CollectOptions, type RunSummary } from "./collect.js";
import { createHttpGet, type HttpGet } from "./http.js";

/**
 * Collection watchdog (docs/collector-resilience-proposal.md, option A). The hourly collector is a scheduled Fly machine; when Fly cannot
 * start it (2026-12-02: "governor policy blocked start: mem_overcommit_exceeded" on two different hosts) nothing runs and nothing is
 * logged. The API machine is always on, so it checks the collection record itself: if no collection run has STARTED within
 * `staleAfterMs`, it runs one collection, exactly as the scheduled job would.
 *
 * Guarantees:
 * - OFF unless BOUNTY_COLLECTION_WATCHDOG=true.
 * - Never overlaps the scheduled collector: runCollection takes the collection advisory lock and returns `already_running` otherwise.
 * - Never forces a fetch: sources that are not due are skipped by the normal cadence and back-off, so a watchdog run can only do what
 *   the scheduled run would have done.
 * - Its own run is recorded like any other (trigger `schedule`, started_by `api-watchdog`), so the next check sees it: at most one
 *   watchdog run per `staleAfterMs`.
 * - One check at a time; a failing check is logged and retried at the next interval, never thrown into the server.
 */
export type WatchdogSettings = { enabled: boolean; intervalMs: number; staleAfterMs: number };
export const WATCHDOG_STARTED_BY = "api-watchdog";

const positiveInt = (v: string | undefined, fallback: number, min: number) => {
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new Error(`invalid collection watchdog setting: ${v} (an integer >= ${min} is required)`);
  return n;
};

export function collectionWatchdogSettings(env: Record<string, string | undefined>): WatchdogSettings {
  return {
    enabled: env.BOUNTY_COLLECTION_WATCHDOG === "true",
    intervalMs: positiveInt(env.BOUNTY_COLLECTION_WATCHDOG_INTERVAL_SECONDS, 900, 60) * 1000,
    staleAfterMs: positiveInt(env.BOUNTY_COLLECTION_WATCHDOG_STALE_MINUTES, 90, 30) * 60_000,
  };
}

export type WatchdogTick =
  | { action: "none"; lastStartedAt: string }
  | { action: "collected"; lastStartedAt: string | null; run: RunSummary };

/** One check: run a collection only when no run has started within staleAfterMs. */
export async function watchdogTick(pool: Pool, o: { staleAfterMs: number; http: HttpGet; now?: () => Date; collect?: (pool: Pool, o: CollectOptions) => Promise<RunSummary> }): Promise<WatchdogTick> {
  const now = o.now ?? (() => new Date());
  const last = (await pool.query<{ started_at: Date | null }>("SELECT max(started_at) AS started_at FROM bounty_collection_runs")).rows[0]?.started_at ?? null;
  if (last && now().getTime() - last.getTime() < o.staleAfterMs) return { action: "none", lastStartedAt: last.toISOString() };
  const run = await (o.collect ?? runCollection)(pool, { trigger: "schedule", startedBy: WATCHDOG_STARTED_BY, http: o.http, now });
  return { action: "collected", lastStartedAt: last ? last.toISOString() : null, run };
}

type Log = { info: (obj: object, msg: string) => void; error: (obj: object, msg: string) => void };

/** Starts the periodic check. Returns a stop function (awaits a check in progress). */
export function startCollectionWatchdog(pool: Pool, settings: WatchdogSettings, log: Log, http: HttpGet = createHttpGet(), collect?: (pool: Pool, o: CollectOptions) => Promise<RunSummary>): () => Promise<void> {
  let running: Promise<void> | null = null;
  let stopped = false;
  const check = () => {
    if (stopped || running) return;
    running = (async () => {
      try {
        const r = await watchdogTick(pool, { staleAfterMs: settings.staleAfterMs, http, ...(collect ? { collect } : {}) });
        if (r.action === "collected") log.info({ last_started_at: r.lastStartedAt, run: r.run.runId, status: r.run.status, checks: r.run.checks.map((c) => ({ source: c.source, outcome: c.outcome, listings: c.listings })) }, "collection_watchdog_ran_collection");
      } catch (error) {
        log.error({ err: error instanceof Error ? error.message : String(error) }, "collection_watchdog_check_failed");
      } finally { running = null; }
    })();
  };
  const timer = setInterval(check, settings.intervalMs);
  timer.unref();
  log.info({ interval_seconds: settings.intervalMs / 1000, stale_after_minutes: settings.staleAfterMs / 60_000 }, "collection_watchdog_enabled");
  return async () => { stopped = true; clearInterval(timer); await running; };
}
