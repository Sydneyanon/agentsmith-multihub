import type { PoolClient } from "pg";
import { canonicalJson } from "../research-state.js";

/**
 * The approval GATE of every repository_research run (step 4, workstream A; draft migration 0034, db/drafts/r4-research-approvals).
 *
 * Where the approval tables exist, a run is created only under a recorded HUMAN approval that names exactly this repository and ref,
 * is approved (not a rejection), has not expired, has not been used by another run, and covers every optional stage the run asks for.
 * The check is made here (clear error codes) and again by the database (the binding guard and the deferred trigger on workflow_runs),
 * so a caller that forgets the gate cannot commit a run.
 *
 * Where the tables do not exist (a database without the draft, e.g. production today), nothing changes: `not_installed` is returned
 * and the caller behaves exactly as before. Naming an approval there is refused, so an approval is never silently ignored.
 */
export type ApprovalErrorCode =
  | "approvals_not_installed" | "approval_required" | "approval_not_found" | "approval_rejected" | "approval_expired" | "approval_already_used"
  | "approval_repository_mismatch" | "approval_commit_mismatch" | "approval_stage_not_approved" | "approval_scope_mismatch"
  | "proposal_not_found" | "proposal_expired" | "already_decided" | "commit_required" | "not_approvable" | "invalid_request";
export class ApprovalError extends Error {
  constructor(public readonly code: ApprovalErrorCode, message: string) { super(message); this.name = "ApprovalError"; }
}

/** The stages an approval covers (what the human approved may run on the target). */
export type ApprovedStages = { structural_analysis: boolean; slither_scan: boolean; dependencies: boolean; apex_shadow: boolean };
export const DEFAULT_STAGES: ApprovedStages = { structural_analysis: true, slither_scan: false, dependencies: false, apex_shadow: false };
export type RunApproval = { decisionId: string };

type Db = Pick<PoolClient, "query">;
export async function approvalsInstalled(db: Db): Promise<boolean> {
  return (await db.query<{ ok: boolean }>("SELECT to_regclass('research_run_approvals') IS NOT NULL AND to_regclass('research_target_decisions') IS NOT NULL AS ok")).rows[0]?.ok === true;
}

/**
 * Serialises work on one proposal or approval for the rest of the transaction. An advisory lock, not SELECT ... FOR UPDATE: the tables are
 * append-only and the runtime role holds SELECT and INSERT only (row locks need UPDATE).
 */
export async function lockRecord(db: Db, id: string): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 18))", [`research-approval:${id}`]);
}

type DecisionRow = { id: string; decision: string; repository: string; ref: string | null; expires_at: Date; stages: Partial<ApprovedStages>; scope: Record<string, unknown>; used_by: string | null; expired: boolean };

/**
 * Verifies the approval for a run about to be created (inside the creating transaction; the decision row is locked so two runs cannot
 * race for one approval). Returns `not_installed` (legacy database: no gate) or `verified`.
 */
export async function checkRunApproval(db: Db, target: { repository: string; ref?: string | undefined },
  wants: { slitherScan: boolean; dependencies: boolean; apexShadow: boolean; structuralAnalysis: boolean; bountyScope?: unknown }, approval: RunApproval | undefined): Promise<"not_installed" | "verified"> {
  if (!(await approvalsInstalled(db))) {
    if (approval) throw new ApprovalError("approvals_not_installed", "an approval was named, but this database has no approval records (draft migration 0034 is not applied)");
    return "not_installed";
  }
  if (!approval) throw new ApprovalError("approval_required", `a repository_research run of ${target.repository} needs a recorded human approval; nothing was created`);
  await lockRecord(db, approval.decisionId);
  const d = (await db.query<DecisionRow>(
    `SELECT d.id, d.decision, d.repository, d.ref, d.expires_at, d.stages, d.scope, d.expires_at <= now() AS expired, a.workflow_run_id AS used_by
       FROM research_target_decisions d LEFT JOIN research_run_approvals a ON a.decision_id = d.id WHERE d.id = $1`, [approval.decisionId])).rows[0];
  if (!d) throw new ApprovalError("approval_not_found", `no approval ${approval.decisionId}`);
  if (d.decision !== "approved") throw new ApprovalError("approval_rejected", `decision ${d.id} is a rejection: it cannot start a run`);
  if (d.expired) throw new ApprovalError("approval_expired", `approval ${d.id} expired at ${d.expires_at.toISOString()}; a new approval is needed`);
  if (d.used_by) throw new ApprovalError("approval_already_used", `approval ${d.id} already started run ${d.used_by}`);
  if (d.repository.toLowerCase() !== target.repository.toLowerCase()) throw new ApprovalError("approval_repository_mismatch", `approval ${d.id} is for ${d.repository}, not ${target.repository}`);
  if ((d.ref ?? null) !== (target.ref ?? null)) throw new ApprovalError("approval_commit_mismatch", `approval ${d.id} is for ${d.ref ?? "the default branch"}, not ${target.ref ?? "the default branch"}: a different commit needs a new approval`);
  const s = { ...DEFAULT_STAGES, ...d.stages };
  for (const [want, key] of [[wants.slitherScan, "slither_scan"], [wants.dependencies, "dependencies"], [wants.apexShadow, "apex_shadow"], [wants.structuralAnalysis, "structural_analysis"]] as const)
    if (want && !s[key]) throw new ApprovalError("approval_stage_not_approved", `approval ${d.id} does not cover the ${key} stage`);
  const approvedScope = d.scope["bounty_scope"] ?? null;
  if (canonicalJson(wants.bountyScope ?? null) !== canonicalJson(approvedScope)) throw new ApprovalError("approval_scope_mismatch", `approval ${d.id} does not record this bounty scope`);
  return "verified";
}

/** Binds the new run to its approval (one run per approval). The database guard re-checks the same conditions. */
export async function bindRunApproval(db: Db, runId: string, approval: RunApproval, createdBy: string): Promise<void> {
  await db.query("INSERT INTO research_run_approvals (workflow_run_id, decision_id) VALUES ($1, $2)", [runId, approval.decisionId]);
  await db.query(
    `INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, reason, payload)
     SELECT $1, 'repository_research.approval_bound', 'workflow_run', r.id, r.correlation_id, 'The run was created under a recorded human approval', jsonb_build_object('decision_id', $3::text)
       FROM workflow_runs r WHERE r.id = $2`, [createdBy, runId, approval.decisionId]);
}

/** The approval record of a run, or why there is none. */
export async function approvalOfRun(db: Db, runId: string): Promise<{ status: "approved"; decision: Record<string, unknown> } | { status: "no_approval_records" | "created_before_approval_records" }> {
  if (!(await approvalsInstalled(db))) return { status: "no_approval_records" };
  const row = (await db.query(
    `SELECT d.id, d.kind, d.proposal_id, d.bounty_program_id, d.decision, d.decided_by, d.decided_by_kind, d.decided_at, d.repository, d.ref, d.commit_binding, d.scope, d.stages, d.note, d.expires_at, d.decision_sha256, a.bound_at
       FROM research_run_approvals a JOIN research_target_decisions d ON d.id = a.decision_id WHERE a.workflow_run_id = $1`, [runId])).rows[0];
  return row ? { status: "approved", decision: row } : { status: "created_before_approval_records" };
}
