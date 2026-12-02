import type { PoolClient } from "pg";
import { ApprovalError } from "./gate.js";

type Db = Pick<PoolClient, "query">;

/**
 * FAIL-CLOSED guard for every AUTOMATIC research-run creator (owner requirement 2026-11-30): the scheduled bounty bridge and the
 * repository monitor may run only where the human-approval gate is fully installed, i.e. the approval tables AND the database trigger
 * that refuse any repository_research run committed without an approval or retargeted/converted afterwards (draft migration 0034). Without both, the job refuses to start
 * and creates nothing, instead of falling back to the legacy behaviour that queued runs with no human step.
 * Human-started paths (manual intake, the operator CLI) are not automatic and are not covered by this guard; where 0034 is applied, the
 * database trigger protects every path.
 */
export async function requireApprovalGate(db: Db, job: string): Promise<void> {
  const r = (await db.query<{ tables: boolean; trigger: boolean }>(
    `SELECT to_regclass('research_run_approvals') IS NOT NULL AND to_regclass('research_target_decisions') IS NOT NULL AS tables,
            (SELECT count(DISTINCT tgname) = 2 FROM pg_trigger WHERE tgrelid = 'workflow_runs'::regclass AND tgname IN ('workflow_runs_research_approval', 'workflow_runs_research_binding') AND tgenabled <> 'D') AS trigger`)).rows[0];
  if (!r?.tables || !r?.trigger) {
    throw new ApprovalError("approvals_not_installed",
      `${job} refuses to run: the human-approval gate (migration 0034: approval tables and the run-approval trigger) is not installed on this database, so it could create research runs without the owner's approval. Nothing was created.`);
  }
}
