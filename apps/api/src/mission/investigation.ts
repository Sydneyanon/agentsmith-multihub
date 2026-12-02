import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { findingRecords, type FindingTier, type InvestigationRecord } from "../analysis/solidity/findings.js";
import { investigationsWithResolution } from "../analysis/solidity/lead-identity.js";
import { decodeUtf8Strict } from "../research-state.js";

/**
 * The investigation of one research run, in the shape the hub's code scan renders (the same shape as the recorded replay):
 * - steps: every step of the run with its status, duration and whether a worker holds a live lease right now (one step at a time);
 * - files: the sealed snapshot's Solidity sources (text, capped), so leads can be shown on their lines;
 * - leads: one per investigation record (findings.ts): class, contract, function, code spans, every evaluation and the evidence tier;
 * - events: hypotheses and evaluations as they were recorded (timestamps), newest last, for the live text box.
 * And the Review queue's findings: the investigation records of recent snapshots, highest tier first. Read-only.
 */

const MAX_FILE_BYTES = 200_000; const MAX_TOTAL_BYTES = 1_500_000; const MAX_FILES = 200;
export const TIER_RANK: Record<FindingTier, number> = { reproduced: 0, supported: 1, inconclusive: 2, hypothesis: 3, weakened: 4 };

type Row = Record<string, any>;
export interface LeadView {
  id: string; class: string | null; contract: string | null; function: string | null; tier: FindingTier; claim: string;
  spans: Array<{ path: string; a: number; b: number }>;
  evals: Array<{ who: string; out: string; independence: string }>;
  reproduced: boolean; engines: string[]; first_seen: string | null;
}

export function leadView(r: InvestigationRecord, firstSeen: Map<string, string>): LeadView {
  const hyps = r.hypotheses.map((h) => h.hypothesis_id);
  const seen = hyps.map((h) => firstSeen.get(h)).filter((x): x is string => !!x).sort()[0] ?? null;
  const indep = new Map(r.challenges.filter((c) => c.evaluation_id).map((c) => [c.evaluation_id!, c.independence]));
  return {
    id: r.investigation_id, class: r.class, contract: r.anchor?.contract ?? null, function: r.anchor?.function ?? null, tier: r.tier,
    claim: r.hypotheses[0]?.claim ?? "",
    spans: r.traceability.anchors.map((a) => ({ path: a.path, a: a.line_start, b: a.line_end })),
    evals: r.evaluations.map((e) => ({ who: e.evaluator, out: e.outcome, independence: indep.get(e.evaluation_id) ?? "unknown-family" })),
    reproduced: r.reproductions.some((x) => !x.abstained && x.outcome === "supports"),
    engines: r.engines.map((e) => e.engine), first_seen: seen,
  };
}

export async function liveInvestigation(pool: Pool, runId: string): Promise<Record<string, unknown> | null> {
  const run = (await pool.query<Row>(`SELECT r.id, r.status, r.workflow_type, r.created_at, r.started_at, r.completed_at, l.repository AS linked_repository, p.id AS bounty_id, p.project_name
      FROM workflow_runs r LEFT JOIN bounty_research_links l ON l.workflow_run_id = r.id LEFT JOIN bounty_programs p ON p.id = l.bounty_program_id WHERE r.id = $1 LIMIT 1`, [runId])).rows[0];
  if (!run) return null;
  const steps = (await pool.query<Row>(`SELECT step_key AS key, status, attempt, started_at, completed_at, lease_owner, lease_expires_at > now() AS live,
      CASE WHEN completed_at IS NOT NULL AND started_at IS NOT NULL THEN (extract(epoch FROM completed_at - started_at) * 1000)::int END AS ms
      FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence`, [runId])).rows
    .map((s) => ({ key: s.key, status: s.status, attempt: s.attempt, started_at: s.started_at, completed_at: s.completed_at, ms: s.ms, live: s.live === true, worker: s.live === true ? s.lease_owner : null }));
  const snap = (await pool.query<Row>("SELECT id, repository, commit_sha, sealed_at, file_count, manifest_sha256 FROM repo_snapshots WHERE workflow_run_id = $1 ORDER BY created_at DESC LIMIT 1", [runId])).rows[0] ?? null;
  let files: Array<{ path: string; text: string }> = []; let filesOmitted = 0; let leads: LeadView[] = []; let events: Array<{ at: string; kind: string; text: string; who: string }> = [];
  if (snap?.sealed_at) {
    const rows = (await pool.query<Row>(`SELECT f.path, f.size_bytes, b.content FROM repo_snapshot_files f LEFT JOIN research_blobs b ON b.content_sha256 = f.blob_sha256
        WHERE f.snapshot_id = $1 AND f.path ~* '\\.sol$' AND f.blob_sha256 IS NOT NULL ORDER BY f.path LIMIT $2`, [snap.id, MAX_FILES + 1])).rows;
    let total = 0;
    for (const r of rows) {
      if (files.length >= MAX_FILES || !r.content || Number(r.size_bytes) > MAX_FILE_BYTES || total + Number(r.size_bytes) > MAX_TOTAL_BYTES) { filesOmitted++; continue; }
      try { files.push({ path: r.path, text: decodeUtf8Strict(r.content) }); total += Number(r.size_bytes); } catch { filesOmitted++; }
    }
    const hyps = (await pool.query<Row>("SELECT id, family, generator_id, created_at FROM hypotheses WHERE snapshot_id = $1", [snap.id])).rows;
    const firstSeen = new Map(hyps.map((h) => [h.id as string, new Date(h.created_at).toISOString()]));
    const { investigations } = await investigationsWithResolution(pool, snap.id);
    const f = await findingRecords(pool, snap.id, investigations);
    leads = f.investigations.map((r) => leadView(r, firstSeen));
    const fnOf = new Map<string, string>(); for (const r of f.investigations) for (const h of r.hypotheses) fnOf.set(h.hypothesis_id, `${r.anchor?.contract ?? "?"}.${r.anchor?.function ?? "?"}`);
    const evals = (await pool.query<Row>("SELECT hypothesis_id, evaluator_id, outcome, created_at FROM hypothesis_evaluations WHERE workflow_run_id = $1", [runId])).rows;
    events = [
      ...hyps.map((h) => ({ at: new Date(h.created_at).toISOString(), kind: "lead", who: String(h.generator_id), text: `${fnOf.get(h.id) ?? "?"} · ${h.family} lead` })),
      ...evals.map((e) => ({ at: new Date(e.created_at).toISOString(), kind: e.outcome, who: String(e.evaluator_id), text: `${fnOf.get(e.hypothesis_id) ?? "?"} → ${e.outcome}` })),
    ].sort((a, b) => a.at.localeCompare(b.at)).slice(-60);
  }
  for (const s of steps) if (s.started_at) events.push({ at: new Date(s.started_at).toISOString(), kind: "step", who: s.key, text: `${s.key} started${s.worker ? ` · worker ${s.worker}` : ""}` });
  events.sort((a, b) => a.at.localeCompare(b.at));
  return {
    source: "live", run: { id: run.id, status: run.status, created_at: run.created_at, started_at: run.started_at, completed_at: run.completed_at },
    bounty: run.bounty_id ? { id: run.bounty_id, project: run.project_name } : null,
    repository: snap?.repository ?? run.linked_repository ?? null, commit: snap?.commit_sha ?? null,
    snapshot: snap ? { id: snap.id, sealed: !!snap.sealed_at, file_count: snap.file_count, manifest_sha256: snap.manifest_sha256 } : null,
    steps, files, files_omitted: filesOmitted, functions: null, leads, events: events.slice(-60),
  };
}

/** The Review queue's findings: investigation records of the most recent sealed snapshots, highest tier first. */
export async function reviewFindings(pool: Pool, snapshots = 8): Promise<Record<string, unknown>> {
  const snaps = (await pool.query<Row>(`SELECT s.id, s.repository, s.commit_sha, s.workflow_run_id, s.sealed_at, p.id AS bounty_id, p.project_name
      FROM repo_snapshots s LEFT JOIN bounty_research_links l ON l.workflow_run_id = s.workflow_run_id LEFT JOIN bounty_programs p ON p.id = l.bounty_program_id
     WHERE s.sealed_at IS NOT NULL AND EXISTS (SELECT 1 FROM hypotheses h WHERE h.snapshot_id = s.id) ORDER BY s.sealed_at DESC LIMIT $1`, [snapshots])).rows;
  const items: Array<Record<string, unknown>> = []; const byTier: Record<string, number> = { reproduced: 0, supported: 0, inconclusive: 0, hypothesis: 0, weakened: 0 };
  for (const s of snaps) {
    const { investigations } = await investigationsWithResolution(pool, s.id);
    const f = await findingRecords(pool, s.id, investigations);
    for (const r of f.investigations) {
      byTier[r.tier] = (byTier[r.tier] ?? 0) + 1;
      items.push({ ...leadView(r, new Map()), snapshot: { id: s.id, repository: s.repository, commit: s.commit_sha, run_id: s.workflow_run_id, sealed_at: s.sealed_at },
        bounty: s.bounty_id ? { id: s.bounty_id, project: s.project_name } : null });
    }
  }
  items.sort((a, b) => TIER_RANK[a.tier as FindingTier] - TIER_RANK[b.tier as FindingTier]);
  return { snapshots: snaps.length, by_tier: byTier, human_review: { available: false, note: "a human confirm/reject API is not built yet; the tier shown is computed from stored records" }, items: items.slice(0, 300) };
}

export function registerInvestigationRoutes(app: FastifyInstance, pool: Pool | undefined): void {
  app.get("/v1/research/runs/:id/investigation", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    const p = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_id" });
    const r = await liveInvestigation(pool, p.data.id);
    return r ?? reply.code(404).send({ error: "not_found" });
  });
  app.get("/v1/review/findings", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    return reviewFindings(pool);
  });
}
