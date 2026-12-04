import type { FastifyInstance, FastifyReply } from "fastify";
import { ResearchModeError } from "./research-mode.js";
import type { Pool } from "pg";
import { z } from "zod";
import { approvalOfRun } from "./gate.js";
import { ApprovalError, decideProposal, getProposal, listApprovals, listProposals, proposeResearchTargets, startApprovedRun } from "./store.js";
import { parseApprovalPublicKey } from "./signed.js";
import { recordSignature, statementForDecision } from "./signatures.js";

/**
 * Research proposals and approvals (step 4, workstream A). Every route is under /v1 and therefore bearer-protected by the default-deny
 * auth hook (the single authenticated operator). The human who decides is named in the body (`decided_by`) and recorded with the
 * decision; proposing never starts a run; a run starts only from an approval (POST .../approvals/:id/start).
 */
const OPERATOR = "operator";
const uuid = z.string().uuid();
const NOT_FOUND = new Set(["proposal_not_found", "approval_not_found"]);
const CONFLICT = new Set(["already_decided", "approval_already_used", "approval_rejected", "approval_expired", "proposal_expired", "approval_commit_mismatch", "approval_repository_mismatch", "approval_stage_not_approved", "approval_scope_mismatch", "not_approvable"]);

export function approvalFailure(reply: FastifyReply, error: unknown) {
  if (error instanceof ResearchModeError) return reply.code(409).send({ error: error.code, message: error.message });
  if (error instanceof ApprovalError) {
    const status = error.code === "approvals_not_installed" ? 503 : NOT_FOUND.has(error.code) ? 404 : CONFLICT.has(error.code) ? 409 : 400;
    return reply.code(status).send({ error: error.code, message: error.message });
  }
  if (error instanceof z.ZodError) return reply.code(400).send({ error: "invalid_request", details: error.flatten() });
  const e = error as { code?: unknown; message?: unknown } | null;
  // the database's own guard (0034) refused: the same rule as the code, reported as a conflict, never as a 500
  if (e?.code === "23514" && /research (approval|mode) refused/.test(String(e.message))) return reply.code(409).send({ error: /\((\w+)\)/.exec(String(e.message))?.[1] ?? "approval_refused", message: String(e.message) });
  throw error;
}

export function registerApprovalRoutes(app: FastifyInstance, pool: Pool | undefined, env: Record<string, string | undefined> = process.env) {
  const need = (reply: FastifyReply) => (pool ? null : reply.code(503).send({ error: "database_not_configured" }));
  // gate 1 (defence in depth only; the worker's own check is the security claim): when set, only signatures by this key are recorded
  const trustedKey = env.APPROVAL_PUBLIC_KEY?.trim() ? parseApprovalPublicKey(env.APPROVAL_PUBLIC_KEY) : null;

  app.get("/v1/research/proposals", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const q = z.object({ state: z.enum(["open", "approved", "rejected", "expired", "all"]).optional(), limit: z.coerce.number().int().min(1).max(500).optional() }).strict().parse(request.query);
      return await listProposals(pool!, { ...(q.state ? { state: q.state } : {}), ...(q.limit ? { limit: q.limit } : {}) });
    } catch (error) { return approvalFailure(reply, error); }
  });
  app.get("/v1/research/proposals/:id", async (request, reply) => {
    if (need(reply)) return reply;
    try { const p = await getProposal(pool!, uuid.parse((request.params as { id: string }).id)); return p ?? reply.code(404).send({ error: "not_found" }); }
    catch (error) { return approvalFailure(reply, error); }
  });
  /** AgentSmith proposes targets from the bounty records (no fetch, no run). */
  app.post("/v1/research/proposals/generate", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ programme: z.string().min(1).max(200).optional(), include_needs_verification: z.boolean().optional() }).strict().parse(request.body ?? {});
      return await proposeResearchTargets(pool!, { proposedBy: "agentsmith-proposer", ...(b.programme ? { programme: b.programme } : {}), ...(b.include_needs_verification ? { includeNeedsVerification: true } : {}) });
    } catch (error) { return approvalFailure(reply, error); }
  });
  /** The human decision: approve (naming the exact commit) or reject. */
  app.post("/v1/research/proposals/:id/decision", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const r = await decideProposal(pool!, uuid.parse((request.params as { id: string }).id), request.body ?? {});
      return reply.code(r.idempotent ? 200 : 201).send(r);
    } catch (error) { return approvalFailure(reply, error); }
  });
  app.get("/v1/research/approvals", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return await listApprovals(pool!); } catch (error) { return approvalFailure(reply, error); }
  });
  /** Starts the ONE run an approval allows (idempotent). */
  app.post("/v1/research/approvals/:id/start", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ started_by: z.string().trim().min(1).max(200).optional() }).strict().parse(request.body ?? {});
      const r = await startApprovedRun(pool!, uuid.parse((request.params as { id: string }).id), b.started_by ?? OPERATOR);
      return reply.code(r.reused ? 200 : 201).send({ ...r, execution_mode: "passive_only", active_testing_allowed: false });
    } catch (error) { return approvalFailure(reply, error); }
  });
  /**
   * Gate 1 of 0034: the canonical statement of an exact-commit approval, for the OWNER to review and sign offline (approvals/sign-main.ts).
   * Unsigned and harmless: it starts nothing. The owner must read what it names (repository, commit, stages, validity) before signing.
   */
  app.get("/v1/research/approvals/:id/statement", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const q = z.object({ ttl_days: z.coerce.number().int().min(1).max(31).optional() }).strict().parse(request.query ?? {});
      const r = await statementForDecision(pool!, uuid.parse((request.params as { id: string }).id), q.ttl_days ? { ttlMs: q.ttl_days * 86_400_000 } : {});
      return reply.header("cache-control", "no-store").send(r);
    } catch (error) { return approvalFailure(reply, error); }
  });
  /** Records the owner's signature of that statement (append-only). The API checks it describes the approval and verifies. */
  app.post("/v1/research/approvals/:id/signature", async (request, reply) => {
    if (need(reply)) return reply;
    try { return reply.code(201).send(await recordSignature(pool!, uuid.parse((request.params as { id: string }).id), request.body ?? {}, { trustedKey })); }
    catch (error) { return approvalFailure(reply, error); }
  });
  app.get("/v1/research/runs/:id/approval", async (request, reply) => {
    if (need(reply)) return reply;
    try { return await approvalOfRun(pool!, uuid.parse((request.params as { id: string }).id)); } catch (error) { return approvalFailure(reply, error); }
  });
}
