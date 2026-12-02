import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { canonicalJson, sha256Hex } from "../research-state.js";
import { ApprovalError, DEFAULT_STAGES, lockRecord } from "./gate.js";
import {
  APPROVAL_PURPOSE, APPROVAL_VERSION, ApprovalStatementError, canonicalApprovalStatement, DEFAULT_STATEMENT_TTL_MS, parseApprovalPublicKey, parseCanonicalStatement,
  signatureMatches, statementTime, type ApprovalPublicKey, type ApprovalStatement, type ReportedSignedApproval,
} from "./signed.js";

/**
 * The API's side of owner-signed approvals (migration 0035, research_approval_signatures; the format and the worker's check: signed.ts).
 *
 *   1. statementForDecision: the API writes the canonical statement of an exact-commit approval for the owner to review and sign OFFLINE
 *      (the API never sees the private key). What the owner signs is what the worker will check: repository, commit, stages, scope digest.
 *   2. recordSignature: the owner (or anyone relaying it) submits statement + signature + public key. Defence in depth only: the API
 *      refuses a statement that does not describe the decision, a signature that does not verify, and, when APPROVAL_PUBLIC_KEY is
 *      configured, any other key. The table is append-only (0035's guards).
 *   3. signedApprovalOfRun: what the worker API serves to the run's own worker (operation `run_signature`). A compromised API can
 *      serve anything here; the security claim rests on the worker's verification, not on these checks.
 */
type Db = Pick<PoolClient, "query">;
type DecisionRow = { id: string; decision: string; repository: string; ref: string | null; commit_binding: string; stages: Record<string, unknown>; scope: Record<string, unknown>; expired: boolean };

export async function signaturesInstalled(db: Db): Promise<boolean> {
  return (await db.query<{ ok: boolean }>("SELECT to_regclass('public.research_approval_signatures') IS NOT NULL AS ok")).rows[0]?.ok === true;
}
const stagesOf = (s: Record<string, unknown>) => { const m = { ...DEFAULT_STAGES, ...s }; return { structural_analysis: m.structural_analysis === true, slither_scan: m.slither_scan === true, dependencies: m.dependencies === true, apex_shadow: m.apex_shadow === true }; };
export const scopeDigest = (scope: Record<string, unknown>) => sha256Hex(canonicalJson(scope ?? {}));

async function decisionFor(db: Db, decisionId: string): Promise<DecisionRow> {
  if (!(await signaturesInstalled(db))) throw new ApprovalError("approvals_not_installed", "this database has no approval signatures (migration 0035 is not applied)");
  const d = (await db.query<DecisionRow>("SELECT id, decision, repository, ref, commit_binding, stages, scope, expires_at <= now() AS expired FROM research_target_decisions WHERE id = $1", [decisionId])).rows[0];
  if (!d) throw new ApprovalError("approval_not_found", `no approval ${decisionId}`);
  if (d.decision !== "approved") throw new ApprovalError("approval_rejected", `decision ${d.id} is a rejection: there is nothing to sign`);
  if (d.commit_binding !== "exact_commit" || !d.ref) throw new ApprovalError("commit_required", `approval ${d.id} does not name an exact commit; only an exact-commit approval can be signed`);
  return d;
}

/** The unsigned statement of an approval, for the owner to sign (issued now, valid `ttlMs`, default 7 days, at most 31). */
export async function statementForDecision(db: Db, decisionId: string, opts: { now?: Date; ttlMs?: number } = {}): Promise<{ statement: string; fields: ApprovalStatement }> {
  const d = await decisionFor(db, decisionId);
  const now = opts.now ?? new Date();
  const fields: ApprovalStatement = { purpose: APPROVAL_PURPOSE, version: APPROVAL_VERSION, decision_id: d.id, repository: d.repository.toLowerCase(), commit: d.ref!,
    stages: stagesOf(d.stages), scope_sha256: scopeDigest(d.scope), issued_at: statementTime(now), expires_at: statementTime(new Date(now.getTime() + Math.min(opts.ttlMs ?? DEFAULT_STATEMENT_TTL_MS, 31 * 86_400_000))) };
  return { statement: canonicalApprovalStatement(fields), fields };
}

export const signatureBody = z.object({
  statement: z.string().min(10).max(2000), signature: z.string().min(1).max(200), public_key: z.string().min(1).max(400), submitted_by: z.string().trim().min(1).max(200),
}).strict();

/** Records an owner signature for an approval (append-only). Throws ApprovalError on any mismatch. */
export async function recordSignature(pool: Pool, decisionId: string, raw: unknown, opts: { trustedKey?: ApprovalPublicKey | null } = {}): Promise<{ signature_id: string; expires_at: string }> {
  const b = signatureBody.parse(raw);
  let s: ApprovalStatement; let key: ApprovalPublicKey;
  try { s = parseCanonicalStatement(b.statement); key = parseApprovalPublicKey(b.public_key); } catch (error) { throw new ApprovalError("invalid_request", error instanceof ApprovalStatementError ? error.message : "invalid statement or key"); }
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await lockRecord(c, decisionId);
    const d = await decisionFor(c, decisionId);
    const differs = [s.decision_id !== d.id && "decision_id", s.repository !== d.repository.toLowerCase() && "repository", s.commit !== d.ref && "commit",
      canonicalJson(s.stages) !== canonicalJson(stagesOf(d.stages)) && "stages", s.scope_sha256 !== scopeDigest(d.scope) && "scope_sha256"].filter(Boolean);
    if (differs.length) throw new ApprovalError("approval_scope_mismatch", `the signed statement does not describe approval ${d.id} (${differs.join(", ")})`);
    if (Date.parse(s.expires_at) <= Date.now()) throw new ApprovalError("approval_expired", `the signed statement expired at ${s.expires_at}`);
    if (opts.trustedKey && opts.trustedKey.raw !== key.raw) throw new ApprovalError("invalid_request", "the statement is signed with a key other than the configured owner key (APPROVAL_PUBLIC_KEY)");
    if (!signatureMatches(s, b.signature, key)) throw new ApprovalError("invalid_request", "the signature does not verify for this statement and key");
    const row = (await c.query<{ id: string }>(
      "INSERT INTO research_approval_signatures (decision_id, statement, signature, public_key, submitted_by) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [d.id, b.statement, b.signature, key.raw, b.submitted_by])).rows[0]!;
    await c.query(`INSERT INTO audit_events (actor, action, entity_type, entity_id, reason, payload) VALUES ($1, 'research_target.approval_signed', 'research_target_decision', $2, $3, $4::jsonb)`,
      [b.submitted_by, d.id, `owner signature recorded for ${s.repository}@${s.commit}`, JSON.stringify({ signature_id: row.id, public_key: key.raw, expires_at: s.expires_at, statement_sha256: sha256Hex(b.statement) })]);
    await c.query("COMMIT");
    return { signature_id: row.id, expires_at: s.expires_at };
  } catch (error) { await c.query("ROLLBACK").catch(() => undefined); throw error; } finally { c.release(); }
}

/**
 * The newest recorded signature of the run's approval, as the worker API serves it (statement fields + signature + public key), or null
 * when the run has no approval, no signature, or the database has no signature table. Read-only.
 */
export async function signedApprovalOfRun(db: Db, runId: string): Promise<ReportedSignedApproval | null> {
  if (!(await signaturesInstalled(db))) return null;
  const row = (await db.query<{ statement: string; signature: string; public_key: string }>(
    `SELECT s.statement, s.signature, s.public_key FROM research_run_approvals a JOIN research_approval_signatures s ON s.decision_id = a.decision_id
      WHERE a.workflow_run_id = $1 ORDER BY s.submitted_at DESC, s.id DESC LIMIT 1`, [runId])).rows[0];
  if (!row) return null;
  return { ...(JSON.parse(row.statement) as ApprovalStatement), signature: row.signature, public_key: row.public_key };
}
