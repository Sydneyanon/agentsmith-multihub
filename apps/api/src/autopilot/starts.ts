import type { Pool, PoolClient } from "pg";
import { startApprovedRunIn } from "../approvals/store.js";

/**
 * Migration 0051: the daily cap counts the runs the autopilot actually STARTS, not the policy decisions it records.
 *
 * Why: approveByPolicy is idempotent per programme, repository and commit, so a pass can reuse an earlier decision (an older policy
 * decision, or a human one on the same proposal) and still start a run. The old count (policy decisions of the last 24 hours) missed such
 * starts: on 2026-12-04 a pass started six runs while the count read five.
 *
 * How: the start and its record commit together. In one transaction this locks the autopilot_control row, rechecks the switch and the count,
 * creates (or takes over) the run under the approval, and records the start. The database trigger on autopilot_starts repeats the check
 * under the same lock, so concurrent passes queue and cannot together exceed the cap; a refused start rolls back the run it would create.
 */

export type StartOutcome =
  | { status: "started"; run_id: string; run_reused: boolean; decision_reused: boolean; decision_kind: "human" | "policy"; started_last_24h: number }
  | { status: "already_started"; run_id: string }
  | { status: "off" | "cap_reached"; started_last_24h: number; daily_cap: number };

export async function startsInstalled(db: Pick<Pool, "query">): Promise<boolean> {
  return (await db.query<{ ok: boolean }>("SELECT to_regclass('public.autopilot_starts') IS NOT NULL AS ok")).rows[0]!.ok;
}

/** Runs the autopilot started in the last 24 hours (0051); before 0051, the policy decisions of the last 24 hours (the old, undercounting basis). */
export async function startsLast24h(db: Pick<Pool, "query">): Promise<{ n: number; basis: "autopilot_starts" | "policy_decisions" }> {
  if (await startsInstalled(db)) return { n: (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM autopilot_starts WHERE started_at > now() - interval '24 hours'")).rows[0]!.n, basis: "autopilot_starts" };
  return { n: (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM research_target_decisions WHERE decided_by_kind = 'policy' AND decided_at > now() - interval '24 hours'")).rows[0]!.n, basis: "policy_decisions" };
}

async function tx<T>(pool: Pool, f: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK").catch(() => undefined); throw e; } finally { c.release(); }
}

export class AutopilotStartsNotInstalled extends Error {
  constructor() { super("autopilot_starts is not installed (migration 0051): the autopilot does not start runs without counting them"); }
}

/**
 * Starts the one run an approval allows, counted against the daily cap, or refuses. A run the autopilot already recorded is never counted
 * or returned for execution again (unfinished runs are resumed separately). `beforeRecord` is a test hook that runs while the lock is held.
 */
export async function startAutopilotRun(pool: Pool, a: { decisionId: string; decisionReused: boolean; policyVersion: string; repository: string; commit: string },
  hooks: { beforeRecord?: () => Promise<void> } = {}): Promise<StartOutcome> {
  if (!(await startsInstalled(pool))) throw new AutopilotStartsNotInstalled();
  return tx(pool, async (c) => {
    const ctl = (await c.query<{ enabled: boolean; daily_cap: number }>("SELECT enabled, daily_cap FROM autopilot_control FOR UPDATE")).rows[0];
    const n = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM autopilot_starts WHERE started_at > now() - interval '24 hours'")).rows[0]!.n;
    if (!ctl?.enabled) return { status: "off", started_last_24h: n, daily_cap: ctl?.daily_cap ?? 0 };
    if (n >= ctl.daily_cap) return { status: "cap_reached", started_last_24h: n, daily_cap: ctl.daily_cap };
    const kind = (await c.query<{ k: "human" | "policy" }>("SELECT decided_by_kind AS k FROM research_target_decisions WHERE id = $1", [a.decisionId])).rows[0]?.k ?? "human";
    const run = await startApprovedRunIn(c, a.decisionId, a.policyVersion);
    if (run.reused && (await c.query("SELECT 1 FROM autopilot_starts WHERE workflow_run_id = $1", [run.run_id])).rowCount) return { status: "already_started", run_id: run.run_id };
    await hooks.beforeRecord?.();
    await c.query(`INSERT INTO autopilot_starts (workflow_run_id, decision_id, decision_kind, decision_reused, run_reused, policy_version, repository, commit_sha)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [run.run_id, a.decisionId, kind, a.decisionReused, run.reused, a.policyVersion, a.repository.toLowerCase(), a.commit]);
    return { status: "started", run_id: run.run_id, run_reused: run.reused, decision_reused: a.decisionReused, decision_kind: kind, started_last_24h: n + 1 };
  });
}
