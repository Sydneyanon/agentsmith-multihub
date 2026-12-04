import { createHash } from "node:crypto";
import { COLLECTION_WORKFLOW_TYPES, readResearchMode } from "./approvals/research-mode.js";
import type { Pool } from "pg";
import { LeaseLostError } from "./step-errors.js";
import { recordStepProgress, type ProgressWrite, type StepProgress } from "./step-progress.js";
import { ApprovalError } from "./approvals/gate.js";

export type ClaimedStep = {
  id: string;
  workflow_run_id: string;
  step_key: string;
  sequence: number;
  role: string;
  attempt: number;
  input: Record<string, unknown>;
  correlation_id: string;
};

/**
 * The human-approval gate at the CLAIM (owner requirement 2026-11-30; draft 0034). "require": the worker claims nothing unless the gate is
 * fully installed (approval tables and both workflow_runs triggers, enabled) and then only steps of repository_research runs that carry
 * a recorded approval. "auto" (tests and local rehearsals on databases without 0034): where the approval tables exist the same rule
 * applies; where they do not, the legacy behaviour. Production always uses "require" (approvalGatePolicy).
 */
export type ApprovalGateMode = "require" | "auto";
export function approvalGatePolicy(env: Record<string, string | undefined>): ApprovalGateMode {
  // Production can never opt out: NODE_ENV=production forces "require" whatever HUB_REQUIRE_APPROVAL_GATE says.
  if (env.NODE_ENV === "production" || env.HUB_REQUIRE_APPROVAL_GATE === "true") return "require";
  return "auto";
}

/**
 * Gate 1 of 0034, residual risk R4: the DIRECT-database worker cannot verify owner signatures (it trusts the database, whose approval
 * guards the owner role can disable). In production it therefore never claims a research step: those are executed only by the option-D
 * remote worker, which verifies the owner's signature itself (worker-remote.ts). "claim" elsewhere (tests, local). The refusal is keyed
 * on the STEP KEYS that fetch or analyse a repository (worker-runtime.ts DIRECT_WORKER_REFUSED_STEP_KEYS), not only on the run's
 * workflow_type, which the owner role controls (re-review NEW-1: a relabelled run).
 */
export type DirectResearchPolicy = "claim" | "refuse";
/**
 * Fail closed (round 3): the direct worker treats EVERY NODE_ENV other than exactly "development" or "test" as production, an unset
 * NODE_ENV included, so a production machine that lost its NODE_ENV still refuses. Tests and local rehearsals say so explicitly.
 */
export const DIRECT_WORKER_NON_PRODUCTION_ENVS: readonly string[] = ["development", "test"];
export function directResearchPolicy(env: Record<string, string | undefined>): DirectResearchPolicy {
  return DIRECT_WORKER_NON_PRODUCTION_ENVS.includes(env.NODE_ENV ?? "") ? "claim" : "refuse";
}

export class WorkflowWorker {
  constructor(
    private readonly pool: Pool,
    private readonly workerId: string,
    private readonly leaseSeconds = 90,
    readonly maxAttempts = 3,
    private readonly approvalGate: ApprovalGateMode = "auto",
    /**
     * R4: step keys this worker never claims (the direct worker in production: every research step key), and with any listed, no step of a
     * repository_research run either. Empty (the default): the API's own claims for remote workers, tests, local rehearsals.
     */
    private readonly refusedStepKeys: readonly string[] = [],
    /**
     * Round 3 NEW-3: when set, the ONLY step keys this worker may claim (the direct worker in production: DIRECT_WORKER_PRODUCTION_ALLOWED_STEP_KEYS
     * in worker-runtime.ts, steps that make no outbound request and run no analysis). null (the default): no allow-list.
     */
    private readonly onlyStepKeys: readonly string[] | null = null,
  ) {
    if (!workerId.trim()) throw new Error("workerId is required");
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 10) throw new Error("leaseSeconds must be at least 10");
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new Error("maxAttempts must be positive");
  }

  /** `onlyRunId` limits the claim to one run (the operator CLI and R1's temporary worker execute exactly the run they were given). */
  async claimNext(allowedStepKeys?: readonly string[], onlyRunId?: string): Promise<ClaimedStep | null> {
    if (allowedStepKeys && allowedStepKeys.length === 0) return null;
    const client = await this.pool.connect();
    try {
      // migration 0050: while the owner's research mode is collection_only (or cannot be read), only collection work is claimable; the
      // database refuses the rest again by trigger. Read before BEGIN so a failed read cannot abort the claim's transaction.
      const mode = await readResearchMode(client);
      const onlyWorkflows = mode.mode === "research_enabled" ? null : [...COLLECTION_WORKFLOW_TYPES];
      await client.query("BEGIN");
      const gate = (await client.query<{ tables: boolean; triggers: boolean }>(
        `SELECT to_regclass('research_run_approvals') IS NOT NULL AND to_regclass('research_target_decisions') IS NOT NULL AS tables,
                (SELECT count(DISTINCT tgname) = 2 FROM pg_trigger WHERE tgrelid = 'workflow_runs'::regclass
                   AND tgname IN ('workflow_runs_research_approval', 'workflow_runs_research_binding') AND tgenabled <> 'D') AS triggers`)).rows[0]!;
      if (this.approvalGate === "require" && !(gate.tables && gate.triggers)) {
        throw new ApprovalError("approvals_not_installed", "the worker refuses to claim: the human-approval gate (migration 0034: approval tables and both run triggers) is not installed on this database");
      }
      // Only approved repository_research runs are claimable where the gate exists (a run queued before 0034 was applied has no approval).
      const approved = gate.tables ? `AND (r.workflow_type <> 'repository_research' OR EXISTS (SELECT 1 FROM public.research_run_approvals ra WHERE ra.workflow_run_id = r.id))` : "";
      const claimed = await client.query<ClaimedStep>(
        `WITH candidate AS (
           SELECT s.id
           FROM workflow_steps s
           JOIN workflow_runs r ON r.id = s.workflow_run_id
           WHERE r.status IN ('queued','running')
             AND (
               s.status = 'queued'
               OR (s.status = 'running' AND s.lease_expires_at < now())
             )
             AND s.attempt < $3
             AND ($4::text[] IS NULL OR s.step_key = ANY($4::text[]))
             AND ($5::uuid IS NULL OR s.workflow_run_id = $5::uuid)
             ${approved}
             AND NOT (s.step_key = ANY($6::text[]))
             AND ($7::text[] IS NULL OR s.step_key = ANY($7::text[]))
             AND ($8::text[] IS NULL OR r.workflow_type = ANY($8::text[]))
             ${this.refusedStepKeys.length ? "AND r.workflow_type <> 'repository_research'" : ""}
             AND NOT EXISTS (
               SELECT 1 FROM workflow_steps prior
               WHERE prior.workflow_run_id = s.workflow_run_id
                 AND prior.sequence < s.sequence
                 AND prior.status <> 'succeeded'
             )
           ORDER BY r.created_at, s.sequence
           FOR UPDATE OF s SKIP LOCKED
           LIMIT 1
         )
         UPDATE workflow_steps s
         SET status = 'running',
             attempt = s.attempt + 1,
             lease_owner = $1,
             lease_expires_at = now() + ($2::int * interval '1 second'),
             started_at = COALESCE(s.started_at, now())
         FROM candidate c
         WHERE s.id = c.id
         RETURNING s.id, s.workflow_run_id, s.step_key, s.sequence, s.role,
                   s.attempt, s.input,
                   (SELECT r.correlation_id FROM workflow_runs r WHERE r.id = s.workflow_run_id) AS correlation_id`,
        [this.workerId, this.leaseSeconds, this.maxAttempts, allowedStepKeys ? [...allowedStepKeys] : null, onlyRunId ?? null, [...this.refusedStepKeys], this.onlyStepKeys ? [...this.onlyStepKeys] : null, onlyWorkflows],
      );
      if (!claimed.rowCount) {
        await client.query("COMMIT");
        return null;
      }
      const step = claimed.rows[0]!;
      await client.query(
        `UPDATE workflow_runs SET status = 'running', started_at = COALESCE(started_at, now())
         WHERE id = $1 AND status IN ('queued','running')`,
        [step.workflow_run_id],
      );
      await client.query(
        `INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, payload)
         VALUES ($1, 'workflow_step.claimed', 'workflow_step', $2, $3,
                 jsonb_build_object('step_key', $4::text, 'attempt', $5::int))`,
        [this.workerId, step.id, step.correlation_id, step.step_key, step.attempt],
      );
      await client.query("COMMIT");
      return step;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Convert abandoned, exhausted leases into terminal failures. Without this
   * sweep, a worker that dies on its final attempt would strand a run forever.
   */
  async reapExhaustedLeases(): Promise<number> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const expired = await client.query<{ id: string; workflow_run_id: string }>(
        `UPDATE workflow_steps
         SET status = 'failed',
             error = COALESCE(error, '{}'::jsonb) ||
               jsonb_build_object('message', 'Worker lease expired after maximum attempts', 'retryable', false),
             completed_at = now(), lease_owner = NULL, lease_expires_at = NULL
         WHERE status = 'running'
           AND lease_expires_at < now()
           AND attempt >= $1
         RETURNING id, workflow_run_id`,
        [this.maxAttempts],
      );
      const runIds = [...new Set(expired.rows.map((row) => row.workflow_run_id))];
      for (const runId of runIds) {
        await client.query(
          `UPDATE workflow_runs SET status = 'failed', completed_at = now()
           WHERE id = $1 AND status IN ('queued','running')`,
          [runId],
        );
      }
      for (const row of expired.rows) {
        await client.query(
          `INSERT INTO audit_events (actor, action, entity_type, entity_id, payload)
           VALUES ($1, 'workflow_step.lease_exhausted', 'workflow_step', $2,
                   jsonb_build_object('max_attempts', $3::int))`,
          [this.workerId, row.id, this.maxAttempts],
        );
      }
      await client.query("COMMIT");
      return expired.rowCount ?? 0;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async heartbeat(stepId: string): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE workflow_steps
       SET lease_expires_at = now() + ($3::int * interval '1 second')
       WHERE id = $1 AND status = 'running' AND lease_owner = $2
         AND lease_expires_at > now()`,
      [stepId, this.workerId, this.leaseSeconds],
    );
    return result.rowCount === 1;
  }


  async persistSourceSnapshot(stepId: string, snapshot: {
    sourceUri: string;
    sourceKind: string;
    content: Record<string, unknown>;
  }): Promise<{ id: string; contentSha256: string }> {
    const serialized = JSON.stringify(snapshot.content);
    const contentSha256 = createHash("sha256").update(serialized).digest("hex");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const owned = await client.query<{ workflow_run_id: string }>(
        `SELECT workflow_run_id FROM workflow_steps
         WHERE id = $1 AND status = 'running' AND lease_owner = $2
           AND lease_expires_at > now()
         FOR UPDATE`,
        [stepId, this.workerId],
      );
      if (!owned.rowCount) throw new LeaseLostError("Step lease lost before source snapshot persistence");
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO source_snapshots
          (workflow_run_id, workflow_step_id, source_uri, source_kind, content_sha256, content)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)
         ON CONFLICT (workflow_run_id, source_uri, content_sha256) DO NOTHING
         RETURNING id`,
        [owned.rows[0]!.workflow_run_id, stepId, snapshot.sourceUri,
          snapshot.sourceKind, contentSha256, serialized],
      );
      const existing = inserted.rows[0] ?? (await client.query<{ id: string }>(
        `SELECT id FROM source_snapshots
         WHERE workflow_run_id = $1 AND source_uri = $2 AND content_sha256 = $3`,
        [owned.rows[0]!.workflow_run_id, snapshot.sourceUri, contentSha256],
      )).rows[0];
      if (!existing) throw new Error("Source snapshot could not be persisted");
      await client.query("COMMIT");
      return { id: existing.id, contentSha256 };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /** Intra-step progress (step-progress.ts): stored only while this worker holds the step's live lease; throttled by the writer. */
  reportProgress(stepId: string, progress: StepProgress): Promise<ProgressWrite> {
    return recordStepProgress(this.pool, { stepId, owner: this.workerId, actor: this.workerId, via: "direct_worker", progress });
  }

  async complete(stepId: string, output: Record<string, unknown> = {}): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ workflow_run_id: string; correlation_id: string }>(
        `UPDATE workflow_steps
         SET status = 'succeeded', output = $3::jsonb, completed_at = now(),
             lease_owner = NULL, lease_expires_at = NULL
         WHERE id = $1 AND status = 'running' AND lease_owner = $2
           AND lease_expires_at > now()
         RETURNING workflow_run_id,
           (SELECT correlation_id FROM workflow_runs WHERE id = workflow_run_id) AS correlation_id`,
        [stepId, this.workerId, JSON.stringify(output)],
      );
      if (!updated.rowCount) throw new LeaseLostError("Step lease lost or step is not owned by this worker");
      const runId = updated.rows[0]!.workflow_run_id;
      const remaining = await client.query(
        `SELECT count(*)::int AS count FROM workflow_steps
         WHERE workflow_run_id = $1 AND status <> 'succeeded'`,
        [runId],
      );
      if (remaining.rows[0]!.count === 0) {
        await client.query(
          "UPDATE workflow_runs SET status = 'succeeded', completed_at = now() WHERE id = $1",
          [runId],
        );
      }
      await client.query(
        `INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, payload)
         VALUES ($1, 'workflow_step.succeeded', 'workflow_step', $2, $3, $4::jsonb)`,
        [this.workerId, stepId, updated.rows[0]!.correlation_id, JSON.stringify(output)],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async fail(stepId: string, reason: string, retryable = true): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const failed = await client.query<{ workflow_run_id: string; attempt: number }>(
        `UPDATE workflow_steps
         SET status = CASE WHEN $3::boolean AND attempt < $4 THEN 'queued' ELSE 'failed' END,
             error = jsonb_build_object('message', left($5::text, 2000), 'retryable', $3::boolean),
             lease_owner = NULL, lease_expires_at = NULL,
             completed_at = CASE WHEN $3::boolean AND attempt < $4 THEN NULL ELSE now() END
         WHERE id = $1 AND status = 'running' AND lease_owner = $2
         RETURNING workflow_run_id, attempt`,
        [stepId, this.workerId, retryable, this.maxAttempts, reason],
      );
      if (!failed.rowCount) throw new LeaseLostError("Step lease lost or step is not owned by this worker");
      const row = failed.rows[0]!;
      if (row.attempt >= this.maxAttempts || !retryable) {
        await client.query(
          "UPDATE workflow_runs SET status = 'failed', completed_at = now() WHERE id = $1",
          [row.workflow_run_id],
        );
      }
      await client.query(
        `INSERT INTO audit_events (actor, action, entity_type, entity_id, payload)
         VALUES ($1, 'workflow_step.failed', 'workflow_step', $2,
                 jsonb_build_object('attempt', $3::int, 'retryable', $4::boolean, 'reason', left($5::text, 2000)))`,
        [this.workerId, stepId, row.attempt, retryable, reason],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
