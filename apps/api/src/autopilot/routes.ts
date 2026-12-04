import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { gatherCandidates, readControl } from "./autopilot.js";
import { POLICY_VERSION, researchScore } from "./policy.js";
import { readResearchMode } from "../approvals/research-mode.js";

/**
 * The autopilot in the hub (operator token): GET /v1/autopilot shows the owner's switch, the cap, the queue in research-score order and
 * the recent policy verdicts with every rule; POST /v1/autopilot/control turns it on or off and sets the daily cap (logged by the database).
 * Before migration 0036 is applied, GET says so (installed: false) and POST refuses.
 */
type Row = Record<string, any>;
const installed = async (pool: Pool) => (await pool.query<{ ok: boolean }>("SELECT to_regclass('public.autopilot_control') IS NOT NULL AS ok")).rows[0]!.ok;

export function registerAutopilotRoutes(app: FastifyInstance, pool: Pool | undefined): void {
  app.get("/v1/autopilot", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    if (!(await installed(pool))) return { installed: false, policy_version: POLICY_VERSION };
    const control = await readControl(pool);
    const row = (await pool.query<Row>("SELECT changed_by, changed_at, note FROM autopilot_control")).rows[0];
    const queue = (await gatherCandidates(pool)).map((c) => { const s = researchScore(c, null);
      return { programme_id: c.programmeId, project: c.project, repository: c.repository, score: s.score, components: s.components, explanation: s.explanation, analysed_before: c.history.analysedCommits.length > 0, active_run: c.history.activeRun }; })
      .sort((a, b) => b.score - a.score || a.repository.localeCompare(b.repository)).slice(0, 25);
    const verdicts = (await pool.query<Row>(`SELECT v.id, v.repository, v.commit_sha, v.verdict, v.rules, v.research_score, v.evaluated_at, p.project_name, a.workflow_run_id AS run_id, r.status AS run_status
        FROM research_policy_verdicts v JOIN bounty_programs p ON p.id = v.bounty_program_id LEFT JOIN research_run_approvals a ON a.decision_id = v.decision_id LEFT JOIN workflow_runs r ON r.id = a.workflow_run_id
       ORDER BY v.evaluated_at DESC LIMIT 30`)).rows.map((v) => ({ ...v, research_score: Number(v.research_score), failed: (v.rules as Array<{ rule: string; passed: boolean }>).filter((x) => !x.passed).map((x) => x.rule) }));
    const mode = await readResearchMode(pool);
    return { installed: true, policy_version: POLICY_VERSION, research_mode: { mode: mode.mode, reason: mode.reason }, control: { enabled: control.enabled, daily_cap: control.dailyCap, started_last_24h: control.startedLast24h, changed_by: row?.changed_by, changed_at: row?.changed_at, note: row?.note }, queue, verdicts };
  });

  app.post("/v1/autopilot/control", async (request, reply) => {
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    if (!(await installed(pool))) return reply.code(409).send({ error: "autopilot_not_installed", message: "migration 0036 is not applied" });
    const b = z.object({ enabled: z.boolean().optional(), daily_cap: z.number().int().min(0).max(50).optional(), note: z.string().max(500).optional() }).strict().safeParse(request.body ?? {});
    if (!b.success || (b.data.enabled === undefined && b.data.daily_cap === undefined)) return reply.code(400).send({ error: "invalid_request", message: "give enabled and/or daily_cap" });
    // migration 0050: the autopilot cannot be turned on while the owner's research mode is collection_only (the database refuses it too)
    if (b.data.enabled === true) { const m = await readResearchMode(pool); if (m.mode !== "research_enabled") return reply.code(409).send({ error: "research_collection_only", message: `the autopilot cannot be enabled: ${m.reason}`, research_mode: m.mode }); }
    await pool.query(`UPDATE autopilot_control SET enabled = COALESCE($1, enabled), daily_cap = COALESCE($2, daily_cap), changed_by = 'owner (hub)', changed_at = now(), note = $3`,
      [b.data.enabled ?? null, b.data.daily_cap ?? null, b.data.note ?? null]);
    const c = await readControl(pool);
    return { enabled: c.enabled, daily_cap: c.dailyCap, started_last_24h: c.startedLast24h };
  });
}
