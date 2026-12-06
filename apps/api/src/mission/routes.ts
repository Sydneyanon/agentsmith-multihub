import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { overview, researchCandidates } from "../bounties/queries.js";
import { REPLAY } from "./replay.generated.js";
import { HUB_CSP } from "../hub-static.js";
import { liveTvData, renderLiveTv } from "./live-tv.js";

/**
 * GET /v1/mission: Mission Control, the main page (read-only). One request for the three live panels:
 * - scout: bounty sources and collection runs as recorded (a sweep is "running" only while a run row says so);
 * - bounties: engine-suitable programmes in the existing priority order (bounties/queries.ts researchCandidates);
 * - current: research runs that are queued, running or awaiting approval, with their steps, and the latest finished run;
 * plus the recorded replay (replay.generated.ts), which the page always labels REPLAY. Nothing here starts, approves or changes work.
 */

export const MISSION_VERSION = "mission/1";
const ACTIVE = ["queued", "running", "awaiting_approval"];
type Row = Record<string, any>;

export function registerMissionRoutes(app: FastifyInstance, pool: Pool | undefined): void {
  // the Live investigation as a plain, no-JavaScript page for an old TV browser (Grok b06039ef #17); behind the bearer token like /v1
  app.get("/hub/live-tv", async (_request, reply) => {
    reply.header("content-security-policy", HUB_CSP).header("x-content-type-options", "nosniff").header("referrer-policy", "no-referrer").header("cache-control", "no-store");
    if (!pool) return reply.code(503).type("text/plain; charset=utf-8").send("no data: the database is not configured");
    return reply.type("text/html; charset=utf-8").send(renderLiveTv(await liveTvData(pool)));
  });
  app.get("/v1/mission", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    const q = (sql: string, params: unknown[] = []) => pool.query<Row>(sql, params).then((r) => r.rows);
    const [[now], sources, runs, candidates, totals, active, finished] = await Promise.all([
      q("SELECT now() AS at"),
      q(`SELECT s.source_key, s.display_name, s.enabled, s.access_status, s.last_success_at, s.next_attempt_at, s.consecutive_failures,
           (SELECT count(DISTINCT o.program_id)::int FROM bounty_observations o JOIN bounty_programs p ON p.id = o.program_id AND p.merged_into IS NULL WHERE o.source_key = s.source_key AND o.listed) AS programmes,
           (SELECT row_to_json(c) FROM (SELECT outcome, started_at, finished_at, listings_extracted, programs_added, programs_updated FROM bounty_source_checks WHERE source_key = s.source_key ORDER BY started_at DESC LIMIT 1) c) AS last_check
         FROM bounty_sources s ORDER BY s.authority, s.source_key`),
      q("SELECT id, trigger, started_by, started_at, finished_at, status FROM bounty_collection_runs ORDER BY started_at DESC LIMIT 6"),
      researchCandidates(pool),
      overview(pool),
      q(`SELECT r.id, r.workflow_type, r.status, r.created_at, r.started_at, l.repository, p.id AS bounty_id, p.project_name,
           (SELECT coalesce(json_agg(json_build_object('key', s.step_key, 'status', s.status, 'started_at', s.started_at, 'completed_at', s.completed_at, 'live', s.lease_expires_at > now()) ORDER BY s.sequence), '[]'::json)
              FROM workflow_steps s WHERE s.workflow_run_id = r.id) AS steps
         FROM workflow_runs r LEFT JOIN bounty_research_links l ON l.workflow_run_id = r.id LEFT JOIN bounty_programs p ON p.id = l.bounty_program_id
        WHERE r.status = ANY($1) AND r.workflow_type = 'repository_research' ORDER BY r.created_at DESC LIMIT 5`, [ACTIVE]),
      q(`SELECT r.id, r.status, coalesce(r.completed_at, r.started_at, r.created_at) AS ended_at, l.repository, p.id AS bounty_id, p.project_name FROM workflow_runs r LEFT JOIN bounty_research_links l ON l.workflow_run_id = r.id
           LEFT JOIN bounty_programs p ON p.id = l.bounty_program_id WHERE r.workflow_type = 'repository_research' AND NOT (r.status = ANY($1)) ORDER BY coalesce(r.completed_at, r.started_at, r.created_at) DESC LIMIT 1`, [ACTIVE]),
    ]);
    const enabled = sources.filter((s) => s.enabled);
    const nextDue = enabled.map((s) => s.next_attempt_at).filter(Boolean).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0] ?? null;
    return {
      version: MISSION_VERSION,
      generated_at: now!.at,
      scout: {
        sweeping: runs.some((r) => r.status === "running" && !r.finished_at),
        last_run: runs[0] ?? null,
        recent_runs: runs,
        next_due_at: nextDue,
        sources: sources.map((s) => ({ key: s.source_key, name: s.display_name, enabled: s.enabled, access_status: s.access_status, programmes: s.programmes,
          last_success_at: s.last_success_at, consecutive_failures: s.consecutive_failures, last_check: s.last_check })),
        totals: { programmes: totals.total, active_or_reported: totals.active_or_reported, new_7d: totals.new_7d },
      },
      bounties: {
        order: "priority (bounty scoring), then reward; engine-suitable and eligible only",
        suitable: candidates.length,
        top: candidates.slice(0, 10),
      },
      current: { active, last_finished: finished[0] ?? null },
      replay: REPLAY,
    };
  });
}
