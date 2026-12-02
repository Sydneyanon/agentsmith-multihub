import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { WORKER_APP_PREFIX, type BuildInfo } from "../engine-status.js";
import { WATCHDOG_STARTED_BY } from "../bounties/watchdog.js";
import { METRICS } from "./catalogue.js";
import { comparisons, componentViews, questions } from "./evaluate.js";
import type { Registry } from "./extract.js";
import { clopperPearson } from "./stats.js";
import { REGISTRY } from "./registry.generated.js";

/**
 * GET /v1/engine/evaluation: the Engine Control Room (read-only). Engine performance comes only from the committed evidence
 * registry (every value with its source file, hash and pointer); machine status and engine activity come from this database at
 * request time. Nothing here supervises, recalibrates or promotes anything: there is no write route, and Sentinel (I8) is not built.
 */

export const ENGINE_EVALUATION_VERSION = "engine-evaluation/1";

type Row = Record<string, any>;
export interface EngineEvaluationOptions { build: BuildInfo; workerApiEnabled: boolean; registry?: Registry }

export function registerEngineEvaluationRoutes(app: FastifyInstance, pool: Pool | undefined, options: EngineEvaluationOptions): void {
  const registry = options.registry ?? REGISTRY;
  const views = componentViews(registry); // static: computed once, validated at start-up
  const qs = questions(views);
  const cmp = comparisons(views);
  const stepKeys = [...new Set(views.flatMap((v) => v.component.stepKeys))];

  app.get("/v1/engine/evaluation", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    const q = (sql: string, params: unknown[] = []) => (pool ? pool.query<Row>(sql, params).then((r) => r.rows, () => null) : Promise.resolve(null));
    const [now, activity, lastCollection, collections24h, workers] = await Promise.all([
      q("SELECT now() AS at"),
      q(`SELECT step_key, status, count(*)::int AS n, max(coalesce(completed_at, started_at)) AS last_at FROM workflow_steps WHERE step_key = ANY($1) GROUP BY 1, 2 ORDER BY 1, 2`, [stepKeys]),
      q("SELECT started_at, finished_at, status, trigger, started_by FROM bounty_collection_runs ORDER BY started_at DESC LIMIT 1"),
      q(`SELECT count(*)::int AS runs, count(*) FILTER (WHERE status = 'succeeded')::int AS succeeded, count(*) FILTER (WHERE started_by = $1)::int AS by_watchdog
         FROM bounty_collection_runs WHERE started_at > now() - interval '24 hours'`, [WATCHDOG_STARTED_BY]),
      q("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name LIKE $1", [`${WORKER_APP_PREFIX} %`]),
    ]);
    const dbOk = now !== null;
    const act = (keys: string[]) => (activity === null ? null : activity.filter((r) => keys.includes(r.step_key)).map((r) => ({ step_key: r.step_key, status: r.status, steps: r.n, last_at: r.last_at })));
    return {
      version: ENGINE_EVALUATION_VERSION,
      generated_at: dbOk ? now![0]!.at : new Date().toISOString(),
      read_only: true,
      thresholds_source: "docs/architecture/sentinel-plan.md §6 (metrics §6.1, labels and SUFF-1 §6.2, gates §6.3–6.4)",
      registry: { version: registry.version, measurements: registry.measurements.length, sources: [...new Set(registry.measurements.map((m) => m.source.path))].sort(),
        generator: "apps/api/src/engine-evaluation/extract.ts" },
      metrics: METRICS,
      components: views.map((v) => ({ ...v, activity_in_this_database: act(v.component.stepKeys) })),
      comparisons: cmp,
      breakdowns: registry.breakdowns.map((b) => ({ ...b, items: b.items.map((i) => ({ ...i, value: i.denominator ? i.numerator / i.denominator : null, interval95: i.denominator ? clopperPearson(i.numerator, i.denominator) : null })) })),
      questions: qs,
      machines: [
        { id: "api", name: "API", state: dbOk ? "running" : "running_database_unreachable", detail: `serving this page; database ${dbOk ? "reachable" : "not reachable"}`,
          build: options.build, source: "this process (build-info.json) and a database round trip" },
        { id: "collector", name: "Bounty collector", state: lastCollection === null ? "unknown" : lastCollection.length === 0 ? "no_runs_recorded" : lastCollection[0]!.status,
          last_run: lastCollection?.[0] ?? null, last_24h: collections24h?.[0] ?? null, source: "bounty_collection_runs in this database" },
        { id: "worker", name: "Research worker", state: options.workerApiEnabled ? "endpoint_enabled" : "not_activated",
          connected_sessions: workers?.[0]?.n ?? null, detail: options.workerApiEnabled ? "the internal worker API is served by this process" : "the internal worker API is not served (owner activation not given)",
          source: "this process's configuration and pg_stat_activity application names" },
        { id: "sentinel", name: "Sentinel (I8)", state: "not_built", detail: "design only; depends on I7 (combined-intelligence measurement). This page reads evidence; it supervises, recalibrates and promotes nothing.",
          source: "docs/architecture/sentinel-i8-prerequisites.md" },
      ],
    };
  });
}
