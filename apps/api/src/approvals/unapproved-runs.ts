import type { Pool } from "pg";
import { requireApprovalGate } from "./require-gate.js";

/**
 * Runs that predate the human-approval gate (owner requirement 2026-11-30). The 0034 trigger only refuses NEW unapproved
 * repository_research runs; a run queued before 0034 was applied has no approval row. The worker never claims such a run (worker.ts),
 * so it would sit queued for ever. This lists them (read-only, the default) and, only on an explicit operator request, cancels them
 * with an audit event. Nothing is approved here: a cancelled run's target can be proposed and approved again through the normal flow.
 */
export type UnapprovedRun = { id: string; status: string; created_at: string; created_by: string | null; repository: string | null; ref: string | null };

export async function listUnapprovedResearchRuns(pool: Pool): Promise<UnapprovedRun[]> {
  await requireApprovalGate(pool, "the unapproved-runs check");
  return (await pool.query<UnapprovedRun>(
    `SELECT r.id, r.status, r.created_at::text AS created_at, r.created_by, r.input->>'value' AS repository, r.input->>'ref' AS ref
       FROM workflow_runs r
      WHERE r.workflow_type = 'repository_research' AND r.status IN ('queued', 'running', 'awaiting_approval')
        AND NOT EXISTS (SELECT 1 FROM research_run_approvals a WHERE a.workflow_run_id = r.id)
      ORDER BY r.created_at`)).rows;
}

/** Cancel every unapproved, unfinished research run (and its unfinished steps) in one transaction, with one audit event per run. */
export async function cancelUnapprovedResearchRuns(pool: Pool, by: string): Promise<{ cancelled: string[] }> {
  if (!by.trim()) throw new Error("cancelling needs the operator's name (--by)");
  await requireApprovalGate(pool, "the unapproved-runs cancel");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const ids = (await c.query<{ id: string; correlation_id: string }>(
      `UPDATE workflow_runs r SET status = 'cancelled', completed_at = now()
        WHERE r.workflow_type = 'repository_research' AND r.status IN ('queued', 'running', 'awaiting_approval')
          AND NOT EXISTS (SELECT 1 FROM research_run_approvals a WHERE a.workflow_run_id = r.id)
        RETURNING r.id, r.correlation_id`)).rows;
    for (const r of ids) {
      await c.query(`UPDATE workflow_steps SET status = 'cancelled' WHERE workflow_run_id = $1 AND status IN ('queued', 'running')`, [r.id]);
      await c.query(`INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, payload)
        VALUES ($1, 'workflow_run.cancelled_unapproved', 'workflow_run', $2, $3, jsonb_build_object('reason', 'queued before the human-approval gate; no approval recorded'))`,
        [by, r.id, r.correlation_id]);
    }
    await c.query("COMMIT");
    return { cancelled: ids.map((r) => r.id) };
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}
