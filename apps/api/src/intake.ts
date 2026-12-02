import { z } from "zod";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { resolveSourceReference, type SourceReference } from "./source-resolver.js";
import { ACQUIRE_STEP_KEY, createRepositoryResearchRunIn, REPOSITORY_RESEARCH_WORKFLOW } from "./acquisition/step.js";
import { assertSafeRef } from "./acquisition/github-source.js";
import { ANALYZE_STEP_KEY, CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY, SLITHER_STEP_KEY } from "./analysis/solidity/keys.js";
import { DEPENDENCY_STEP_KEY } from "./acquisition/dependencies.js";
import { approvalsInstalled } from "./approvals/gate.js";
import { INTAKE_APPROVAL_TTL_MS, recordApprovalIn } from "./approvals/store.js";
import { approvalFailure } from "./approvals/api.js";

export const intakeSchema = z.object({
  kind: z.enum(["url", "idea"]),
  value: z.string().trim().min(3).max(4_000),
  source: z.enum(["user", "x", "github", "website", "other"]).default("user"),
  notes: z.string().trim().max(8_000).optional(),
  /** Repository URLs only: optional stages, OFF unless requested. APEX shadow is never available through intake. */
  analysis: z.object({ dependencies: z.boolean().optional(), slither_scan: z.boolean().optional() }).strict().optional(),
}).strict();

export const TEMPLATE_WORKFLOW = "link_or_idea_intake";
export const TEMPLATE_WORKFLOW_DESCRIPTION = "question template workflow, not an analysis: it records the lead and produces template research questions; no source is acquired or analysed";

/**
 * A GitHub repository URL that intake turns into a real repository_research run: https://github.com/owner/repo, or
 * https://github.com/owner/repo/tree/<sha-or-ref> (a single-segment ref; a ref with slashes is ambiguous with a path and is not taken).
 * Any other GitHub URL (a file, an issue, a ref plus a path) returns null and keeps the template workflow.
 */
export function repositoryIntakeTarget(reference: SourceReference | null): { repository: string; ref?: string } | null {
  if (!reference?.repository || reference.host !== "github.com") return null;
  const repository = `${reference.repository.owner}/${reference.repository.name}`;
  if (reference.kind === "github_repository") return { repository };
  const parts = new URL(reference.canonicalUrl).pathname.split("/").filter(Boolean);
  if (parts.length !== 4 || parts[2] !== "tree") return null;
  let ref: string;
  try { ref = decodeURIComponent(parts[3]!); assertSafeRef(ref); } catch { return null; }
  return { repository, ref };
}

const URL_PATTERN = /^https?:\/\//i;
export const isAllowedIntakeUrl = (value: string) => URL_PATTERN.test(value);

const workflow = [
  ["resolve_source", "intake"],
  ["identify_project", "researcher"],
  ["locate_official_repositories", "repository_scout"],
  ["establish_authorization", "scope_guard"],
  ["map_attack_surface", "code_hunter"],
  ["generate_hypotheses", "logic_hunter"],
  ["independent_challenge", "independent_judge"],
  ["prepare_research_brief", "report_writer"],
] as const;

export function registerIntakeRoutes(app: FastifyInstance, pool: Pool | undefined) {
  app.post("/v1/intake", async (request, reply) => {
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    const parsed = intakeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_intake", details: parsed.error.flatten() });
    }

    const input = parsed.data;
    let sourceReference: ReturnType<typeof resolveSourceReference> | null = null;
    if (input.kind === "url") {
      if (!isAllowedIntakeUrl(input.value)) {
        return reply.code(400).send({ error: "url_must_use_http_or_https" });
      }
      try {
        sourceReference = resolveSourceReference(input.value);
      } catch (error) {
        return reply.code(400).send({
          error: "unsafe_or_invalid_source_url",
          message: error instanceof Error ? error.message : "Invalid source URL",
        });
      }
    }

    const target = repositoryIntakeTarget(sourceReference);
    if (input.analysis && !target) return reply.code(400).send({ error: "analysis_options_need_a_repository_url", message: "analysis options apply to GitHub repository URLs only" });
    if (target) return createRepositoryIntake(request, reply, pool, input, target);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const run = await client.query<{ id: string; correlation_id: string }>(
        `INSERT INTO workflow_runs (workflow_type, status, input, created_by)
         VALUES ('link_or_idea_intake', 'queued', $1::jsonb, 'user')
         RETURNING id, correlation_id`,
        [JSON.stringify({
          kind: input.kind,
          value: input.value,
          source: input.source,
          notes: input.notes ?? null,
          execution_mode: "passive_only",
          authorization_status: "unverified",
          source_reference: sourceReference,
        })],
      );
      const runId = run.rows[0]!.id;
      for (const [sequence, step] of workflow.entries()) {
        await client.query(
          `INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [runId, step[0], sequence, step[1], JSON.stringify({
            intake_kind: input.kind,
            ...((step[0] === "resolve_source" || step[0] === "identify_project") ? {
              value: input.value,
              source: input.source,
              notes: input.notes ?? null,
              source_reference: sourceReference,
              execution_mode: "passive_only",
              authorization_status: "unverified",
            } : {}),
          })],
        );
      }
      await client.query(
        `INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, reason, payload)
         VALUES ('user', 'intake.created', 'workflow_run', $1, $2,
                 'User submitted a research URL or idea',
                 jsonb_build_object('kind', $3::text, 'source', $4::text, 'passive_only', true))`,
        [runId, run.rows[0]!.correlation_id, input.kind, input.source],
      );
      await client.query("COMMIT");
      return reply.code(202).send({
        id: runId,
        correlationId: run.rows[0]!.correlation_id,
        status: "queued",
        workflow_type: TEMPLATE_WORKFLOW,
        workflow_description: TEMPLATE_WORKFLOW_DESCRIPTION,
        next: "passive_source_resolution",
        next_description: "A worker resolves the source and fills question templates. This is a question template workflow, not an analysis: submit a GitHub repository URL for a real repository analysis.",
        safety: "No active testing is initiated by intake.",
      });
    } catch (error) {
      await client.query("ROLLBACK");
      request.log.error({ err: error }, "Failed to create intake workflow");
      return reply.code(500).send({ error: "intake_creation_failed" });
    } finally {
      client.release();
    }
  });
}

type Intake = z.infer<typeof intakeSchema>;
async function createRepositoryIntake(request: FastifyRequest, reply: FastifyReply, pool: Pool, input: Intake, target: { repository: string; ref?: string }) {
  const dependencies = input.analysis?.dependencies === true;
  const slitherScan = input.analysis?.slither_scan === true;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Step 4 (draft 0034): where approval records exist, the operator's submission IS the human approval act. It is recorded first, bound
    // to exactly this repository and ref (or the default branch, resolved and recorded at acquisition) and these stages, and used once.
    const approval = (await approvalsInstalled(client)) ? await recordApprovalIn(client, { kind: "manual_intake", decidedBy: "operator", repository: target.repository, ref: target.ref ?? null,
      stages: { structural_analysis: true, slither_scan: slitherScan, dependencies }, note: `POST /v1/intake by the authenticated operator: ${input.value}`.slice(0, 2000), ttlMs: INTAKE_APPROVAL_TTL_MS }) : null;
    // the same creation as the targeted promotion and create-run-main: structural analysis on; dependencies and Slither only on request; never APEX
    const { runId } = await createRepositoryResearchRunIn(client, { repository: target.repository, ...(target.ref ? { ref: target.ref } : {}) }, "user",
      { structuralAnalysis: true, dependencies, slitherScan, intake: { submitted_url: input.value, source: input.source, notes: input.notes ?? null }, ...(approval ? { approval } : {}) });
    const run = await client.query<{ correlation_id: string }>("SELECT correlation_id FROM workflow_runs WHERE id = $1", [runId]);
    await client.query(
      `INSERT INTO audit_events (actor, action, entity_type, entity_id, correlation_id, reason, payload)
       VALUES ('user', 'intake.created', 'workflow_run', $1, $2, 'User submitted a GitHub repository URL: a repository_research run was queued',
               jsonb_build_object('kind', 'url'::text, 'source', $3::text, 'passive_only', true, 'workflow_type', $4::text, 'repository', $5::text, 'ref', $6::text))`,
      [runId, run.rows[0]!.correlation_id, input.source, REPOSITORY_RESEARCH_WORKFLOW, target.repository, target.ref ?? null]);
    await client.query("COMMIT");
    const steps = [ACQUIRE_STEP_KEY, ...(dependencies ? [DEPENDENCY_STEP_KEY] : []), ANALYZE_STEP_KEY, ...(slitherScan ? [SLITHER_STEP_KEY] : []), CHALLENGE_STEP_KEY, DOSSIER_STEP_KEY];
    return reply.code(202).send({
      id: runId,
      correlationId: run.rows[0]!.correlation_id,
      status: "queued",
      workflow_type: REPOSITORY_RESEARCH_WORKFLOW,
      workflow_description: "repository analysis: the source is acquired as a sealed snapshot and analysed structurally; leads are challenged and a dossier is built",
      repository: target.repository,
      ref: target.ref ?? null,
      approval: approval ? { decision_id: approval.decisionId, kind: "manual_intake", decided_by: "operator", note: "your intake submission is recorded as the human approval of exactly this repository, ref and stages" } : { status: "no_approval_records", note: "this database has no approval records (draft migration 0034 not applied)" },
      commit_resolution: target.ref ? "the given ref is resolved to a commit at acquisition and recorded" : "no ref given: the default branch's commit is resolved at acquisition and recorded",
      steps,
      next: ACQUIRE_STEP_KEY,
      next_description: "Queued: nothing runs until a research worker with STRUCTURAL_ANALYSIS_ENABLED=true claims the run (direct, or remote with a run-scoped token).",
      safety: "No active testing is initiated by intake: the repository is read passively and nothing in it is executed.",
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if ((error as { name?: string }).name === "ApprovalError" || (error as { code?: string }).code === "23514") { try { return approvalFailure(reply, error); } catch { /* not an approval refusal */ } }
    request.log.error({ err: error }, "Failed to create repository intake run");
    return reply.code(500).send({ error: "intake_creation_failed" });
  } finally {
    client.release();
  }
}
