import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CollectOptions, RunSummary } from "../bounties/collect.js";
import type { HttpGet } from "../bounties/http.js";
import { collectionWatchdogSettings, startCollectionWatchdog, watchdogTick, WATCHDOG_STARTED_BY } from "../bounties/watchdog.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * The collection watchdog (docs/collector-resilience-proposal.md, option A) on a THROWAWAY database. No network: the HTTP client below
 * refuses every request, and the timer tests use a stub collector.
 */
const COLLECTION_LOCK = 7_341_109_233; // bounties/collect.ts
const noNetwork: HttpGet = async (url) => { throw new Error(`no network in this test (${url})`); };
const HOUR = 3_600_000;

describe("collection watchdog settings", () => {
  it("is off unless explicitly enabled, with 15-minute checks and a 90-minute threshold by default", () => {
    expect(collectionWatchdogSettings({})).toEqual({ enabled: false, intervalMs: 900_000, staleAfterMs: 5_400_000 });
    expect(collectionWatchdogSettings({ BOUNTY_COLLECTION_WATCHDOG: "1" }).enabled).toBe(false);
    expect(collectionWatchdogSettings({ BOUNTY_COLLECTION_WATCHDOG: "true" }).enabled).toBe(true);
    expect(collectionWatchdogSettings({ BOUNTY_COLLECTION_WATCHDOG_INTERVAL_SECONDS: "120", BOUNTY_COLLECTION_WATCHDOG_STALE_MINUTES: "75" })).toMatchObject({ intervalMs: 120_000, staleAfterMs: 4_500_000 });
  });
  it("refuses settings that would make it run too often", () => {
    expect(() => collectionWatchdogSettings({ BOUNTY_COLLECTION_WATCHDOG_INTERVAL_SECONDS: "5" })).toThrow(/>= 60/);
    expect(() => collectionWatchdogSettings({ BOUNTY_COLLECTION_WATCHDOG_STALE_MINUTES: "10" })).toThrow(/>= 30/);
    expect(() => collectionWatchdogSettings({ BOUNTY_COLLECTION_WATCHDOG_STALE_MINUTES: "abc" })).toThrow(/integer/);
  });
});

describe.skipIf(skipIntegration)("collection watchdog on a real database", () => {
  let db: TestDatabase;
  // Migration 0059 records the owner's Cantina decision as a 'manual' source_enabled row in bounty_collection_runs (as the enable route
  // does). These tests start from a database where no collection has ever run, so that record is removed first.
  beforeEach(async () => { db = await migratedTestDatabase(); await (db.ownerPool ?? db.pool).query("DELETE FROM bounty_collection_runs WHERE summary->>'action' IN ('source_enabled', 'source_disabled')"); });
  afterEach(async () => { await db?.drop(); });
  const runs = async () => (await db.pool.query<{ trigger: string; started_by: string }>("SELECT trigger, started_by FROM bounty_collection_runs ORDER BY started_at")).rows;
  const seedRun = (agoMs: number) => db.pool.query("INSERT INTO bounty_collection_runs (trigger, started_by, started_at, finished_at, status) VALUES ('schedule', 'collector@test', now() - $1 * interval '1 millisecond', now() - $1 * interval '1 millisecond', 'succeeded')", [agoMs]);

  it("with no collection ever: runs one, recorded as a scheduled run by the watchdog, without forcing any source", async () => {
    const r = await watchdogTick(db.pool, { staleAfterMs: 90 * 60_000, http: noNetwork });
    expect(r.action).toBe("collected");
    expect(await runs()).toEqual([{ trigger: "schedule", started_by: WATCHDOG_STARTED_BY }]);
    // the next check sees its own run and does nothing
    expect((await watchdogTick(db.pool, { staleAfterMs: 90 * 60_000, http: noNetwork })).action).toBe("none");
    expect((await runs()).length).toBe(1);
  });

  it("does nothing while the scheduled collector is on time, and collects once it has been silent too long", async () => {
    await seedRun(30 * 60_000);
    expect((await watchdogTick(db.pool, { staleAfterMs: 90 * 60_000, http: noNetwork })).action).toBe("none");
    expect((await runs()).length).toBe(1);
    await db.pool.query("UPDATE bounty_collection_runs SET started_at = now() - interval '2 hours'");
    const r = await watchdogTick(db.pool, { staleAfterMs: 90 * 60_000, http: noNetwork });
    expect(r.action).toBe("collected");
    expect((await runs()).map((x) => x.started_by)).toEqual(["collector@test", WATCHDOG_STARTED_BY]);
  });

  it("never overlaps a collection in progress: with the collection lock held it records nothing", async () => {
    await seedRun(3 * HOUR);
    const holder = await db.pool.connect();
    try {
      await holder.query("SELECT pg_advisory_lock($1)", [COLLECTION_LOCK]);
      const r = await watchdogTick(db.pool, { staleAfterMs: 90 * 60_000, http: noNetwork });
      expect(r.action).toBe("collected");
      if (r.action === "collected") expect(r.run.status).toBe("already_running");
      expect((await runs()).length).toBe(1);
    } finally { await holder.query("SELECT pg_advisory_unlock($1)", [COLLECTION_LOCK]); holder.release(); }
  });

  it("passes the scheduled collector's options: trigger schedule, its own name, and no force", async () => {
    const seen: CollectOptions[] = [];
    await watchdogTick(db.pool, { staleAfterMs: 90 * 60_000, http: noNetwork, collect: async (_p, o) => { seen.push(o); return { runId: null, status: "already_running", checks: [] }; } });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ trigger: "schedule", startedBy: WATCHDOG_STARTED_BY });
    expect(seen[0]!.force).toBeUndefined();
    expect(seen[0]!.sources).toBeUndefined();
  });

  it("the timer runs one check at a time, logs a failing check instead of throwing, and stop() waits for a check in progress", async () => {
    let active = 0; let maxActive = 0; let calls = 0; let finished = 0;
    const logs: string[] = [];
    const fakePool = { query: async () => ({ rows: [{ started_at: null }] }) } as never; // reports no run: every check wants to collect
    const slow = async (): Promise<RunSummary> => {
      active += 1; maxActive = Math.max(maxActive, active); calls += 1;
      await new Promise((r) => setTimeout(r, 120));
      active -= 1; finished += 1;
      if (calls === 1) throw new Error("boom");
      return { runId: null, status: "already_running", checks: [] };
    };
    const stop = startCollectionWatchdog(fakePool, { enabled: true, intervalMs: 20, staleAfterMs: 1 }, { info: (_o, m) => logs.push(m), error: (_o, m) => logs.push(m) }, noNetwork, slow);
    await new Promise((r) => setTimeout(r, 450));
    await stop();
    expect(maxActive).toBe(1);               // ticks every 20 ms, checks of 120 ms: never two at once
    expect(calls).toBeGreaterThanOrEqual(2);  // it kept going after the failure
    expect(finished).toBe(calls);             // stop() waited for the check in progress
    expect(logs).toContain("collection_watchdog_enabled");
    expect(logs).toContain("collection_watchdog_check_failed");
    const after = calls; await new Promise((r) => setTimeout(r, 100));
    expect(calls).toBe(after);                // nothing runs after stop()
  });
});
