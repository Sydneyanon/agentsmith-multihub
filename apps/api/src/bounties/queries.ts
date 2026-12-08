import type { Pool } from "pg";
import { classifyEligibility, eligibilitySummary, type Eligibility } from "./eligibility.js";
import { LIFECYCLE_LADDER, programmeLifecycle, type LifecycleState } from "./lifecycle.js";
import { resolveProgrammeRepositories } from "./repo-resolve.js";
import type { Resolution } from "./resolve.js";
import { SCORING_VERSION } from "./rank.js";

/** Classify a stored row's resolved fields + verification into an eligibility tier (pure; no official verification is invented). */
export function eligOf(resolved: unknown, verification: string): Eligibility {
  return classifyEligibility({ resolved: (resolved ?? {}) as Resolution["resolved"], verification } as Resolution);
}

/** The honest headline: of all collected programmes, how many are genuinely eligible / need verification / out of this engine's scope. */
export async function eligibilityOverview(pool: Pool): Promise<Record<string, number>> {
  const rows = await pool.query<{ resolved: unknown; verification: string }>("SELECT resolved, verification FROM bounty_programs WHERE merged_into IS NULL");
  return eligibilitySummary(rows.rows.map((r) => eligOf(r.resolved, r.verification)));
}

async function tableExists(pool: Pool, name: string): Promise<boolean> {
  return (await pool.query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1", [name])).rows.length > 0;
}
/** 0055 is applied (dismissed programmes, sightings, hunt selections): deploy-safe reads skip what is not there yet */
async function xFeedInstalled(pool: Pool): Promise<boolean> {
  return (await pool.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bounty_programs' AND column_name='dismissed_at'")).rows.length > 0;
}

/**
 * Database-backed coverage metrics (task 4/Priority-4): the honest answer to "how much are we actually researching, not just collecting".
 * Every number is measured from the tables — nothing is estimated. Deploy-safe: the bridge (0012) and monitor (0013) tables may be
 * absent in production, in which case their metrics are zero rather than an error. "Researched" means a sealed snapshot exists for one
 * of a programme's repositories — a fetch or a queued run never counts.
 */
export async function coverageMetrics(pool: Pool): Promise<Record<string, unknown>> {
  const progs = await pool.query<{ id: string; resolved: Resolution["resolved"]; verification: string }>(
    "SELECT id, resolved, verification FROM bounty_programs WHERE merged_into IS NULL");
  const sealed = new Set((await pool.query<{ r: string }>("SELECT DISTINCT repository AS r FROM repo_snapshots WHERE sealed_at IS NOT NULL")).rows.map((x) => x.r));
  // Verified enrichment mappings (officially_confirmed / official_documentation), batch-loaded; a programme's repositories are the
  // resolved-field repos UNION its verified mappings. Deploy-safe: empty when 0014 is absent.
  const verifiedMap = new Map<string, string[]>();
  if (await tableExists(pool, "bounty_repository_mappings")) {
    for (const row of (await pool.query<{ p: string; r: string }>(
      "SELECT bounty_program_id AS p, repository AS r FROM bounty_repository_mappings WHERE verification_status IN ('officially_confirmed','official_documentation')")).rows) {
      (verifiedMap.get(row.p) ?? verifiedMap.set(row.p, []).get(row.p)!).push(row.r);
    }
  }

  let discovered = 0, eligible = 0, with_repositories = 0, eligible_researched = 0, eligible_awaiting = 0, eligible_awaiting_discovery = 0;
  const eligibleRepos = new Set<string>();
  for (const p of progs.rows) {
    discovered += 1;
    const e = classifyEligibility({ resolved: p.resolved ?? {}, verification: p.verification } as Resolution);
    const repos = [...new Set([...resolveProgrammeRepositories(p.resolved).repositories, ...(verifiedMap.get(p.id) ?? [])])];
    if (repos.length > 0) with_repositories += 1;
    if (e.tier === "eligible") {
      eligible += 1;
      for (const r of repos) eligibleRepos.add(r);
      if (repos.length === 0) eligible_awaiting_discovery += 1;             // eligible, no repository mapped yet -> needs enrichment
      const anySealed = repos.some((r) => sealed.has(r));
      if (repos.length > 0 && anySealed) eligible_researched += 1; else eligible_awaiting += 1;
    }
  }
  const repositories_eligible = eligibleRepos.size;
  let repositories_analysed = 0;
  for (const r of eligibleRepos) if (sealed.has(r)) repositories_analysed += 1;

  // Monitor + rescan metrics (zero if the tables are not present).
  const monitors = (await tableExists(pool, "repository_monitors"))
    ? (await pool.query<{ tracked: number; pending: number; unavailable: number }>(
        `SELECT count(*)::int AS tracked, count(*) FILTER (WHERE last_outcome = 'rescan_queued')::int AS pending, count(*) FILTER (WHERE enabled = false)::int AS unavailable FROM repository_monitors`)).rows[0]!
    : { tracked: 0, pending: 0, unavailable: 0 };
  const monitorErrors = (await tableExists(pool, "repository_monitor_checks"))
    ? Number((await pool.query("SELECT count(*)::int AS n FROM repository_monitor_checks WHERE outcome = 'error' AND checked_at > now() - interval '7 days'")).rows[0]!.n)
    : 0;
  // Rescan runs are repository_research runs created by the monitor.
  const rescans = (await pool.query<{ status: string; n: number }>(
    `SELECT status, count(*)::int AS n FROM workflow_runs WHERE workflow_type = 'repository_research' AND created_by = 'repo-monitor' GROUP BY status`)).rows;
  const byStatus = (s: string) => rescans.find((r) => r.status === s)?.n ?? 0;
  const research_runs_failed = Number((await pool.query("SELECT count(*)::int AS n FROM workflow_runs WHERE workflow_type = 'repository_research' AND status = 'failed'")).rows[0]!.n);

  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return {
    programmes: { discovered, eligible, with_repositories, awaiting_repository_discovery: eligible_awaiting_discovery, researched: eligible_researched, awaiting_research: eligible_awaiting },
    repositories: { eligible: repositories_eligible, analysed: repositories_analysed, tracked: monitors.tracked, pending_rescan: monitors.pending, unavailable: monitors.unavailable },
    rescans: { queued: byStatus("queued"), running: byStatus("running"), awaiting_approval: byStatus("awaiting_approval"), completed: byStatus("succeeded"), failed: byStatus("failed") },
    failures: { research_runs_failed, monitor_errors_7d: monitorErrors },
    coverage_pct: { eligible_of_discovered: pct(eligible, discovered), researched_of_eligible: pct(eligible_researched, eligible), repos_analysed_of_eligible: pct(repositories_analysed, repositories_eligible) },
    note: "Findings and their review state are in the research overview (/v1/research/overview); confirmed findings remain 0 by design.",
  };
}

/**
 * Enrichment metrics (operator visibility): the state of programme -> repository discovery, measured from bounty_repository_mappings.
 * Deploy-safe: returns available=false with zeros when 0014 is absent. Mapping statuses are the DB source of truth; per-attempt fetch
 * outcomes (robots/no-repo/HTTP errors) are in the enrichment job logs, not persisted as metrics.
 */
/** The enrichment pass is scheduled daily; a day plus two hours of slack before the hub flags it. */
export const ENRICH_OVERDUE_HOURS = 26;
export async function enrichmentMetrics(pool: Pool, now: Date = new Date()): Promise<Record<string, unknown>> {
  if (!(await tableExists(pool, "bounty_repository_mappings"))) {
    return { available: false, by_status: {}, programmes_mapped: 0, repositories_verified: 0, scope_changed: 0, last_mapping_checked_at: null, overdue: false };
  }
  const by = (await pool.query<{ s: string; n: number }>("SELECT verification_status AS s, count(*)::int AS n FROM bounty_repository_mappings GROUP BY 1")).rows;
  const n = (s: string) => by.find((r) => r.s === s)?.n ?? 0;
  const programmes_mapped = Number((await pool.query("SELECT count(DISTINCT bounty_program_id)::int AS n FROM bounty_repository_mappings WHERE verification_status IN ('officially_confirmed','official_documentation')")).rows[0]!.n);
  const repositories_verified = Number((await pool.query("SELECT count(DISTINCT repository)::int AS n FROM bounty_repository_mappings WHERE verification_status IN ('officially_confirmed','official_documentation')")).rows[0]!.n);
  // Scope change: a documentation-confirmed mapping that was not seen on the latest check of its programme (dropped from the page).
  const scope_changed = Number((await pool.query(
    `SELECT count(*)::int AS n FROM bounty_repository_mappings m
       WHERE m.verification_status = 'official_documentation' AND m.last_seen_at IS NOT NULL
         AND m.last_seen_at < (SELECT max(last_seen_at) FROM bounty_repository_mappings m2 WHERE m2.bounty_program_id = m.bounty_program_id)`)).rows[0]!.n);
  // The enrichment pass runs daily and persists no run record: the newest mapping it checked is the only trace in the database. A pass that
  // found nothing writes nothing, so this is "the last mapping written", not proof of the last pass; older than ENRICH_OVERDUE_HOURS is a
  // prompt to look at the job's logs, never a claim that it failed.
  const lastRaw = (await pool.query<{ t: Date | null }>("SELECT max(last_checked_at) AS t FROM bounty_repository_mappings")).rows[0]?.t ?? null;
  const last_mapping_checked_at = lastRaw ? new Date(lastRaw).toISOString() : null;
  const overdue = last_mapping_checked_at !== null && now.getTime() - Date.parse(last_mapping_checked_at) > ENRICH_OVERDUE_HOURS * 3_600_000;
  return {
    available: true, last_mapping_checked_at, overdue, overdue_after_hours: ENRICH_OVERDUE_HOURS,
    by_status: {
      officially_confirmed: n("officially_confirmed"), official_documentation: n("official_documentation"),
      inferred_unverified: n("inferred_unverified"), rejected: n("rejected"), unavailable: n("unavailable"),
    },
    programmes_mapped, repositories_verified, scope_changed,
    research_ready: n("officially_confirmed") + n("official_documentation"),
    note: "Only officially_confirmed / official_documentation mappings may enter research automatically.",
  };
}

/**
 * Programme lifecycle counts for the operator dashboard (task 4/7): how many programmes are at each evidence-based state
 * (discovered .. eligible_for_research .. scanning .. completed) plus the side states. Deploy-safe: the research-link table (0012)
 * may not be applied in production, in which case run-overlay states are simply absent and every programme rests on the pre-run ladder.
 * It never conflates discovery with eligibility — the counts come from the same deterministic classifier + lifecycle used everywhere.
 */
export async function lifecycleOverview(pool: Pool): Promise<{ total: number; counts: Record<LifecycleState, number>; ladder: LifecycleState[] }> {
  const hasLinks = (await pool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'bounty_research_links'")).rows.length > 0;
  const runByProgram = new Map<string, string>();
  if (hasLinks) {
    const lr = await pool.query<{ bounty_program_id: string; status: string }>(
      `SELECT l.bounty_program_id, r.status FROM bounty_research_links l JOIN workflow_runs r ON r.id = l.workflow_run_id ORDER BY l.created_at DESC`);
    for (const row of lr.rows) if (!runByProgram.has(row.bounty_program_id)) runByProgram.set(row.bounty_program_id, row.status);
  }
  const { rows } = await pool.query<{ id: string; resolved: Resolution["resolved"]; verification: string; status: string }>(
    "SELECT id, resolved, verification, status FROM bounty_programs WHERE merged_into IS NULL");
  const counts = Object.fromEntries((["discovered", "officially_verified", "scope_retrieved", "smart_contract_target_confirmed", "reward_confirmed", "eligible_for_research", "queued_for_scan", "scanning", "scanned", "finding_under_review", "completed", "needs_verification", "out_of_engine_scope", "ineligible", "paused", "unavailable", "source_restricted"] as LifecycleState[]).map((s) => [s, 0])) as Record<LifecycleState, number>;
  for (const p of rows) {
    const e = classifyEligibility({ resolved: p.resolved ?? {}, verification: p.verification } as Resolution);
    const hasReward = (p.resolved?.maxReward?.value ?? null) !== null && (p.resolved?.maxReward?.value ?? undefined) !== undefined;
    const runStatus = runByProgram.get(p.id);
    const state = programmeLifecycle({
      tier: e.tier, engineSuitable: e.engineSuitable, verification: p.verification, status: p.status, hasReward,
      repositoriesResolved: resolveProgrammeRepositories(p.resolved).repositories.length > 0,
      run: runStatus ? { status: runStatus } : null,
    });
    counts[state] += 1;
  }
  return { total: rows.length, counts, ladder: LIFECYCLE_LADDER };
}

/** Engine-suitable programmes a human could take toward an investigation, ranked. "eligible" = officially confirmed; the rest need verification. */
export async function researchCandidates(pool: Pool): Promise<Array<Record<string, unknown>>> {
  const { items } = await listPrograms(pool, { sort: "priority", limit: 1000 });
  const out: Array<Record<string, unknown>> = [];
  for (const r of items as Array<Record<string, unknown>>) {
    const e = eligOf(r.resolved, String(r.verification));
    if (!e.engineSuitable || e.tier === "ineligible") continue;
    // Programme -> repository mapping (task 6/Priority 2): which GitHub repos a candidate points at, and whether any was resolved.
    // A candidate with no repository is a mapping GAP the operator/enrichment should target — never invent an association.
    const repositories = resolveProgrammeRepositories(r.resolved as Resolution["resolved"]).repositories;
    out.push({ id: r.id, project: r.project_name, key: r.canonical_key, verification: r.verification, priority: r.priority === null ? null : Number(r.priority),
      reward: r.reward, eligibility: e, repositories, has_repository: repositories.length > 0 });
  }
  return out;
}

/** Read models for the API and the dashboard. Public projections carry programme facts and provenance links only. */
export type ListFilters = { /** include programmes the owner dismissed (0055); off by default */ includeDismissed?: boolean; q?: string; chain?: string; tech?: string; category?: string; source?: string; status?: string; verification?: string; verificationStrength?: "likely" | "confirmed"; minReward?: number; needsVerification?: boolean;
  sort?: "priority" | "reward" | "discovered" | "updated" | "completeness"; limit?: number; offset?: number };

const SORTS: Record<NonNullable<ListFilters["sort"]>, string> = {
  priority: "s.priority DESC NULLS LAST, reward DESC NULLS LAST, p.project_name",
  reward: "reward DESC NULLS LAST, s.priority DESC NULLS LAST, p.project_name",
  discovered: "p.first_seen_at DESC, p.project_name",
  updated: "p.updated_at DESC, p.project_name",
  completeness: "(s.components->'completeness'->>'score')::numeric DESC NULLS LAST, s.priority DESC NULLS LAST",
};

const BASE = `
  SELECT p.id, p.canonical_key, p.project_name, p.resolved, p.status, p.status_basis, p.verification, p.verification_strength, p.verification_evidence, s.scoring_version, p.first_seen_at, p.last_seen_at, p.last_checked_at, p.last_verified_at, p.updated_at,
         NULLIF(p.resolved->'maxReward'->>'value', '')::numeric AS reward, s.priority, s.components, s.explanation,
         (SELECT coalesce(json_agg(json_build_object('source', o.source_key, 'url', o.source_url, 'listed', o.listed, 'last_observed_at', o.last_observed_at) ORDER BY src.authority), '[]'::json)
            FROM bounty_observations o JOIN bounty_sources src USING (source_key) WHERE o.program_id = p.id) AS sources
    FROM bounty_programs p
    -- the score of the current SCORING_VERSION; until a programme is re-scored under it, its latest earlier score (labelled by version)
    LEFT JOIN LATERAL (SELECT * FROM bounty_scores x WHERE x.program_id = p.id ORDER BY (x.scoring_version = '${SCORING_VERSION}') DESC, x.computed_at DESC LIMIT 1) s ON true
   WHERE p.merged_into IS NULL`;

export async function listPrograms(pool: Pool, f: ListFilters): Promise<{ total: number; items: Array<Record<string, unknown>> }> {
  const where: string[] = []; const args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replaceAll("$?", `$${args.length}`)); };
  if (f.q) add("(p.project_name ILIKE $? OR p.resolved->'programmeName'->>'value' ILIKE $? OR p.canonical_key ILIKE $?)", `%${f.q.replace(/[%_\\]/g, "\\$&")}%`);
  if (f.chain) add("EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p.resolved->'chains'->'value', '[]')) c WHERE lower(c) = lower($?))", f.chain);
  if (f.tech) add("EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p.resolved->'technologies'->'value', '[]') || coalesce(p.resolved->'assetTypes'->'value', '[]')) c WHERE lower(c) LIKE lower($?))", `%${f.tech}%`);
  if (f.category) add("EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(p.resolved->'categories'->'value', '[]')) c WHERE lower(c) = lower($?))", f.category);
  if (f.source) add("EXISTS (SELECT 1 FROM bounty_observations o WHERE o.program_id = p.id AND (o.source_key = $? OR lower(o.fields->>'platform') = lower($?)))", f.source);
  if (f.status) add("p.status = $?", f.status);
  if (f.verification) add("p.verification = $?", f.verification);
  if (f.verificationStrength) { add("p.verification = $?", "project_announced"); add("p.verification_strength = $?", f.verificationStrength); }
  if (f.minReward !== undefined) add("NULLIF(p.resolved->'maxReward'->>'value', '')::numeric >= $?", f.minReward);
  if (f.needsVerification) where.push("p.verification <> 'official_confirmed'");
  if (!f.includeDismissed && await xFeedInstalled(pool)) where.push("p.dismissed_at IS NULL");
  const filtered = `WITH b AS (${BASE}${where.length ? ` AND ${where.join(" AND ")}` : ""}) `;
  const order = SORTS[f.sort ?? "priority"].replaceAll("s.priority", "priority").replaceAll("s.components", "components").replaceAll("p.project_name", "project_name").replaceAll("p.first_seen_at", "first_seen_at").replaceAll("p.updated_at", "updated_at");
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 1000); const offset = Math.max(f.offset ?? 0, 0);
  const rows = await pool.query(`${filtered} SELECT *, count(*) OVER () AS total FROM b ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, args);
  return { total: rows.rows[0] ? Number(rows.rows[0].total) : 0, items: rows.rows.map(({ total: _t, ...r }) => r) };
}

export async function overview(pool: Pool): Promise<Record<string, unknown>> {
  const r = await pool.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE status = 'active')::int AS active_official,
      count(*) FILTER (WHERE status IN ('active', 'reported_active'))::int AS active_or_reported,
      count(*) FILTER (WHERE verification IN ('official_confirmed', 'official_stale'))::int AS officially_listed,
      count(*) FILTER (WHERE verification = 'official_confirmed')::int AS officially_confirmed,
      count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM bounty_observations o JOIN bounty_sources s USING (source_key) WHERE o.program_id = p.id AND s.kind = 'official_platform'))::int AS without_official_source,
      count(*) FILTER (WHERE verification <> 'official_confirmed')::int AS needs_verification,
      count(*) FILTER (WHERE verification = 'conflicting')::int AS conflicting,
      count(*) FILTER (WHERE first_seen_at > now() - interval '7 days')::int AS new_7d,
      count(*) FILTER (WHERE status IN ('no_longer_listed', 'closed'))::int AS ended_or_delisted
    FROM bounty_programs p WHERE merged_into IS NULL`);
  const changed = await pool.query<{ n: number }>("SELECT count(DISTINCT program_id)::int AS n FROM bounty_program_changes WHERE field NOT LIKE '\\_%' AND changed_at > now() - interval '7 days'");
  const last = await pool.query<{ source_key: string; last_success_at: Date | null }>("SELECT source_key, last_success_at FROM bounty_sources WHERE last_success_at IS NOT NULL ORDER BY last_success_at DESC LIMIT 1");
  const dup = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM bounty_duplicate_candidates WHERE status = 'open'");
  return { ...r.rows[0], changed_7d: changed.rows[0]!.n, open_duplicate_candidates: dup.rows[0]!.n, last_successful_collection: last.rows[0] ?? null, eligibility: await eligibilityOverview(pool) };
}

export async function programDetail(pool: Pool, id: string): Promise<Record<string, unknown> | null> {
  const p = await pool.query(`${BASE} AND p.id = $1`, [id]);
  if (!p.rows[0]) {
    const merged = await pool.query<{ merged_into: string | null }>("SELECT merged_into FROM bounty_programs WHERE id = $1", [id]);
    return merged.rows[0]?.merged_into ? { merged_into: merged.rows[0].merged_into } : null;
  }
  const obs = await pool.query(`SELECT o.id, o.source_key, s.display_name, s.kind, s.authority, o.source_ref, o.source_url, o.source_title, o.source_author, o.published_at, o.match_basis, o.extraction_method,
      o.fields, o.listed, o.first_observed_at, o.last_observed_at, o.import_id FROM bounty_observations o JOIN bounty_sources s USING (source_key) WHERE o.program_id = $1 ORDER BY s.authority, o.first_observed_at`, [id]);
  const changes = await pool.query("SELECT field, old_value, new_value, source_key, changed_at FROM bounty_program_changes WHERE program_id = $1 ORDER BY changed_at DESC, id DESC LIMIT 200", [id]);
  const dups = await pool.query(`SELECT d.id, d.reason, d.status, d.created_at, d.decided_by, CASE WHEN d.program_a = $1 THEN d.program_b ELSE d.program_a END AS other_id, o.project_name AS other_name, o.canonical_key AS other_key
      FROM bounty_duplicate_candidates d JOIN bounty_programs o ON o.id = CASE WHEN d.program_a = $1 THEN d.program_b ELSE d.program_a END WHERE $1 IN (d.program_a, d.program_b) ORDER BY d.created_at`, [id]);
  const scores = await pool.query("SELECT scoring_version, computed_at, priority FROM bounty_scores WHERE program_id = $1 ORDER BY computed_at DESC", [id]);
  // research on this programme: every linked run, newest first, with its current (first unfinished) step
  const research = await pool.query(`SELECT r.id AS run_id, r.status, l.repository, l.reason, r.created_at, r.completed_at, s.step_key AS step, s.lease_expires_at > now() AS live
      FROM bounty_research_links l JOIN workflow_runs r ON r.id = l.workflow_run_id
      LEFT JOIN LATERAL (SELECT step_key, lease_expires_at FROM workflow_steps x WHERE x.workflow_run_id = r.id AND x.status <> 'succeeded' ORDER BY x.sequence LIMIT 1) s ON true
     WHERE l.bounty_program_id = $1 ORDER BY r.created_at DESC LIMIT 20`, [id]);
  const mapped = await tableExists(pool, "bounty_repository_mappings")
    ? (await pool.query("SELECT repository, verification_status, confidence FROM bounty_repository_mappings WHERE bounty_program_id = $1 ORDER BY repository", [id])).rows : [];
  // 0055: the X entries on this programme, its "seen on X" notes and the history of the owner's hunt tick
  const x = await xFeedInstalled(pool) ? {
    x_entries: (await pool.query(`SELECT id, title, url, source_url, status, trust_level, trust_score, trust_basis, payout_model, bond_required, bond_text, unverified_link, poster_handle, match_basis, created_at, decision_note
      FROM bounty_suggestions WHERE program_id = $1 ORDER BY created_at DESC`, [id])).rows,
    sightings: (await pool.query("SELECT source_url, matched_existing, seen_at FROM bounty_x_sightings WHERE program_id = $1 ORDER BY seen_at DESC LIMIT 50", [id])).rows,
    hunt_history: (await pool.query("SELECT selected, decided_by, decided_at, note, trust_score, bond_required, bond_acknowledged FROM bounty_hunt_selections WHERE program_id = $1 ORDER BY decided_at DESC, id DESC LIMIT 50", [id])).rows,
  } : {};
  return { ...p.rows[0], ...x, eligibility: eligOf(p.rows[0].resolved, p.rows[0].verification), observations: obs.rows, changes: changes.rows, duplicates: dups.rows, score_history: scores.rows,
    repositories: { from_programme_facts: resolveProgrammeRepositories(p.rows[0].resolved as Resolution["resolved"]).repositories, mapped }, research: research.rows };
}

export async function health(pool: Pool): Promise<Record<string, unknown>> {
  const sources = await pool.query(`SELECT s.source_key, s.display_name, s.kind, s.authority, s.collection_method, s.enabled, s.access_status, s.access_note, s.min_interval_seconds, s.last_attempt_at, s.last_success_at,
      s.last_error, s.consecutive_failures, s.next_attempt_at,
      (SELECT count(*)::int FROM bounty_observations o WHERE o.source_key = s.source_key) AS observations,
      (SELECT count(*)::int FROM bounty_observations o WHERE o.source_key = s.source_key AND o.listed) AS listed,
      (SELECT count(DISTINCT o.program_id)::int FROM bounty_observations o JOIN bounty_programs p ON p.id = o.program_id AND p.merged_into IS NULL WHERE o.source_key = s.source_key) AS programs_shown,
      (SELECT row_to_json(c) FROM (SELECT outcome, started_at, finished_at, http_status, bytes, pages, listings_extracted, programs_added, programs_updated, observations_unchanged, duplicates_matched, needs_verification, delisted, error
         FROM bounty_source_checks WHERE source_key = s.source_key ORDER BY started_at DESC LIMIT 1) c) AS last_check,
      -- The last check that actually tried the source. A daily source is skipped as not due every hour in between, and the newest check
      -- alone would hide a failed attempt behind those skips; this keeps the failure visible until a later attempt succeeds.
      (SELECT row_to_json(a) FROM (SELECT outcome, started_at, finished_at, http_status, error
         FROM bounty_source_checks WHERE source_key = s.source_key AND outcome IN ('fetched', 'empty', 'failed') ORDER BY started_at DESC LIMIT 1) a) AS last_attempt
    FROM bounty_sources s ORDER BY s.authority, s.source_key`);
  const runs = await pool.query("SELECT id, trigger, started_by, started_at, finished_at, status, summary FROM bounty_collection_runs ORDER BY started_at DESC LIMIT 20");
  return { sources: sources.rows, runs: runs.rows };
}

export async function listImports(pool: Pool): Promise<Array<Record<string, unknown>>> {
  return (await pool.query("SELECT id, submitted_url, left(submitted_text, 300) AS submitted_text_preview, url_kind, submitted_by, submitted_at, fetched_at, extracted_at, status, report FROM bounty_imports ORDER BY submitted_at DESC LIMIT 100")).rows;
}

export async function listDuplicates(pool: Pool, status = "open"): Promise<Array<Record<string, unknown>>> {
  return (await pool.query(`SELECT d.id, d.reason, d.status, d.created_at, a.id AS a_id, a.project_name AS a_name, a.canonical_key AS a_key, b.id AS b_id, b.project_name AS b_name, b.canonical_key AS b_key
    FROM bounty_duplicate_candidates d JOIN bounty_programs a ON a.id = d.program_a JOIN bounty_programs b ON b.id = d.program_b WHERE d.status = $1 ORDER BY d.created_at DESC LIMIT 500`, [status])).rows;
}

/** The public feed: programme facts, scores and provenance links only. No descriptions, no import text, no operator notes, no errors. */
/**
 * Sources whose CONTENT may be collected internally and fed to the engine, but may NOT be republished on the public page without the
 * platform's written permission. HackenProof's terms permit personal/internal use and forbid reproducing/publishing Content (owner
 * decision, docs/source-access-decisions.md). On the public feed we therefore suppress any field value these sources are the basis for
 * (falling back to a non-restricted source where one exists) and drop them from the advertised source list. AgentSmith's own derived
 * eligibility tier is not the platform's content and is kept.
 */
export const RESTRICTED_PUBLIC_SOURCES = new Set(["hackenproof"]);

export type ResolvedFieldView = { value: unknown; source: string; conflicts?: Array<{ value: unknown; source: string }> };
/** Public-feed view of a resolved field: if a display-restricted source is the basis, fall back to the best non-restricted conflict, or hide. */
export function publicFieldView(f: ResolvedFieldView | undefined): ResolvedFieldView | undefined {
  if (!f || !RESTRICTED_PUBLIC_SOURCES.has(f.source)) return f;
  const alt = (f.conflicts ?? []).find((c) => !RESTRICTED_PUBLIC_SOURCES.has(c.source));
  return alt ? { ...f, value: alt.value, source: alt.source } : { ...f, value: null, source: "" };
}

/** Hack notes are the owner's (owner routes only): on the public feed a hack boost line says only its size. */
export function publicExplanation(lines: unknown): unknown {
  if (!Array.isArray(lines)) return lines;
  return lines.map((l) => (typeof l === "string" && l.startsWith("hack boost") ? l.replace(/^(hack boost \+[\d.]+).*$/, "$1 (a recent hack in the same kind of code)") : l));
}

export async function publicFeed(pool: Pool): Promise<Record<string, unknown>> {
  const { items } = await listPrograms(pool, { sort: "priority", limit: 1000 });
  const v = (r: Record<string, unknown>, k: string): ResolvedFieldView | undefined =>
    publicFieldView((r.resolved as Record<string, ResolvedFieldView>)[k]);
  const pub = items.map((r) => ({
    id: r.id, key: r.canonical_key, project: r.project_name, programme: v(r, "programmeName")?.value ?? null, platform: v(r, "platform")?.value ?? null,
    official_url: v(r, "officialUrl")?.value ?? null,
    max_reward: v(r, "maxReward")?.value ?? null, currency: v(r, "rewardCurrency")?.value ?? null, reward_type: v(r, "rewardType")?.value ?? null, reward_source: v(r, "maxReward")?.source ?? null,
    reward_conflicts: (v(r, "maxReward")?.conflicts ?? []).length,
    tiers: ((v(r, "tiers")?.value as Array<{ severity: string; asset: string | null; min: number | null; max: number | null }> | undefined) ?? []).map((t) => ({ severity: t.severity, asset: t.asset, min: t.min, max: t.max })),
    chains: v(r, "chains")?.value ?? [], asset_types: v(r, "assetTypes")?.value ?? [], technologies: v(r, "technologies")?.value ?? [], categories: v(r, "categories")?.value ?? [],
    kyc: v(r, "kycRequired")?.value ?? null, fee: v(r, "submissionFee")?.value ?? null, launched: v(r, "launchedAt")?.value ?? null, source_updated: v(r, "sourceUpdatedAt")?.value ?? null,
    status: r.status, status_basis: r.status_basis, verification: r.verification,
    verification_strength: r.verification === "project_announced" ? r.verification_strength ?? null : null,
    verification_basis: r.verification === "project_announced" ? (r.verification_evidence as { reason?: string } | null)?.reason ?? null : null,
    scoring_version: r.scoring_version ?? null, priority: r.priority === null ? null : Number(r.priority), components: r.components, explanation: publicExplanation(r.explanation),
    first_seen: r.first_seen_at, last_checked: r.last_checked_at, last_verified: r.last_verified_at, updated: r.updated_at,
    sources: (r.sources as Array<{ source: string; url: string | null; listed: boolean }>).filter((s) => s.source !== "operator" && s.source !== "text-import" && !RESTRICTED_PUBLIC_SOURCES.has(s.source)).map((s) => ({ source: s.source, url: s.source === "web-import" ? null : s.url, listed: s.listed })),
    eligibility: eligOf(r.resolved, r.verification as string),
  }));
  const h = await health(pool);
  return {
    generated_at: new Date().toISOString(), scoring_version: SCORING_VERSION, overview: await overview(pool), eligibility: eligibilitySummary(pub.map((x) => x.eligibility)), programmes: pub,
    sources: (h.sources as Array<Record<string, unknown>>).map((s) => ({ key: s.source_key, name: s.display_name, kind: s.kind, enabled: s.enabled, access_status: s.access_status, access_note: s.access_note,
      last_success_at: s.last_success_at, programmes: s.programs_shown,
      // The outcome of the last real attempt (fetched, empty or failed), never a "not due" skip that came after it. No error text: the public
      // feed carries no errors.
      last_outcome: (s.last_attempt as { outcome?: string } | null)?.outcome ?? (s.last_check as { outcome?: string } | null)?.outcome ?? null,
      last_attempt_at: (s.last_attempt as { started_at?: string } | null)?.started_at ?? null,
      failing: Number(s.consecutive_failures) > 0 })),
  };
}

/**
 * The Bounties page's priority board: every programme in priority order (the scoring of bounty_scores, then reward), with its
 * eligibility, whether a repository is known, and whether research is being worked on for it right now. "Working" is read from
 * workflow runs linked to the programme (bounty_research_links) that are queued, running or awaiting approval; a run's current step
 * is the first step that has not succeeded, and it is "live" only while a worker holds an unexpired lease.
 */
export async function priorityBoard(pool: Pool, limit = 200): Promise<{ total: number; items: Array<Record<string, unknown>> }> {
  const { total, items } = await listPrograms(pool, { sort: "priority", limit });
  const ids = items.map((r) => r.id as string);
  const runs = ids.length ? (await pool.query<{ program_id: string; run_id: string; status: string; repository: string; step_key: string | null; step_status: string | null; live: boolean | null; started_at: Date | null }>(
    `SELECT l.bounty_program_id AS program_id, r.id AS run_id, r.status, l.repository, s.step_key, s.status AS step_status, s.lease_expires_at > now() AS live, r.started_at
       FROM bounty_research_links l JOIN workflow_runs r ON r.id = l.workflow_run_id
       LEFT JOIN LATERAL (SELECT step_key, status, lease_expires_at FROM workflow_steps x WHERE x.workflow_run_id = r.id AND x.status <> 'succeeded' ORDER BY x.sequence LIMIT 1) s ON true
      WHERE l.bounty_program_id = ANY($1::uuid[]) AND r.status IN ('queued','running','awaiting_approval')
      ORDER BY r.created_at DESC`, [ids])).rows : [];
  const verified = new Map<string, string[]>();
  if (ids.length && await tableExists(pool, "bounty_repository_mappings")) {
    for (const row of (await pool.query<{ p: string; r: string }>("SELECT bounty_program_id AS p, repository AS r FROM bounty_repository_mappings WHERE bounty_program_id = ANY($1::uuid[]) AND verification_status IN ('officially_confirmed','official_documentation')", [ids])).rows)
      verified.set(row.p, [...(verified.get(row.p) ?? []), row.r]);
  }
  const x = ids.length ? await xBoardFacts(pool, ids) : new Map<string, XBoardFacts>();
  return { total, items: items.map((r) => {
    const e = eligOf(r.resolved, String(r.verification));
    const repositories = [...new Set([...resolveProgrammeRepositories(r.resolved as Resolution["resolved"]).repositories, ...(verified.get(r.id as string) ?? [])])];
    const w = runs.find((x) => x.program_id === r.id);
    const resolved = r.resolved as Record<string, { value?: unknown } | undefined>;
    return { id: r.id, project: r.project_name, key: r.canonical_key, priority: r.priority === null ? null : Number(r.priority), reward: r.reward === null ? null : Number(r.reward),
      status: r.status, verification: r.verification, eligibility: { tier: e.tier, engineSuitable: e.engineSuitable }, has_repository: repositories.length > 0,
      chains: Array.isArray(resolved.chains?.value) ? resolved.chains!.value : [], first_seen_at: r.first_seen_at, sources: (r.sources as Array<{ source: string }>).map((s) => s.source),
      working: w ? { run_id: w.run_id, status: w.status, repository: w.repository, step: w.step_key, step_status: w.step_status, live: w.live === true, started_at: w.started_at } : null,
      ...boardExtras(r, x.get(r.id as string)) };
  }) };
}

/** What the board shows about an X entry, the hunt tick and the "seen on X" note of a programme (0055). */
export type XBoardFacts = { x: Record<string, unknown> | null; suggestion_status: string | null; seen_on_x: string | null; hunt: { selected: boolean; decided_by: string; decided_at: string; bond_acknowledged: boolean } | null };
async function xBoardFacts(pool: Pool, ids: string[]): Promise<Map<string, XBoardFacts>> {
  const out = new Map<string, XBoardFacts>();
  if (!(await xFeedInstalled(pool))) return out;
  const get = (id: string) => out.get(id) ?? out.set(id, { x: null, suggestion_status: null, seen_on_x: null, hunt: null }).get(id)!;
  for (const r of (await pool.query<{ program_id: string; x: Record<string, unknown>; status: string | null }>(
    `SELECT DISTINCT ON (o.program_id) o.program_id, o.fields->'xEntry' AS x, s.status FROM bounty_observations o
       LEFT JOIN bounty_suggestions s ON 'x-scout:' || s.id::text = o.source_ref
      WHERE o.program_id = ANY($1::uuid[]) AND o.source_key = 'x-scout' AND o.fields ? 'xEntry' AND coalesce(s.status, '') <> 'dismissed'
      ORDER BY o.program_id, o.last_observed_at DESC, o.id`, [ids])).rows) { const f = get(r.program_id); f.x = r.x; f.suggestion_status = r.status; }
  for (const r of (await pool.query<{ program_id: string; at: Date }>("SELECT program_id, max(seen_at) AS at FROM bounty_x_sightings WHERE program_id = ANY($1::uuid[]) GROUP BY program_id", [ids])).rows) get(r.program_id).seen_on_x = r.at.toISOString();
  for (const r of (await pool.query<{ program_id: string; selected: boolean; decided_by: string; decided_at: Date; bond_acknowledged: boolean }>(
    "SELECT DISTINCT ON (program_id) program_id, selected, decided_by, decided_at, bond_acknowledged FROM bounty_hunt_selections WHERE program_id = ANY($1::uuid[]) ORDER BY program_id, decided_at DESC, id DESC", [ids])).rows) {
    get(r.program_id).hunt = { selected: r.selected, decided_by: r.decided_by, decided_at: r.decided_at.toISOString(), bond_acknowledged: r.bond_acknowledged };
  }
  return out;
}
function boardExtras(r: Record<string, unknown>, f: XBoardFacts | undefined): Record<string, unknown> {
  const comps = (r.components ?? {}) as Record<string, { score?: number | null; value?: number | null } | undefined>;
  const expl = Array.isArray(r.explanation) ? (r.explanation as string[]) : [];
  const resolved = r.resolved as Record<string, { value?: unknown } | undefined>;
  const x = f?.x ?? null;
  const fee = resolved.submissionFee?.value as { amount?: number } | undefined;
  return {
    scoring_version: r.scoring_version ?? null,
    official_url: typeof resolved.officialUrl?.value === "string" ? resolved.officialUrl.value : null,
    trust: typeof comps.credibility?.score === "number" ? comps.credibility.score : null,
    expected_profit_usd: typeof comps.profit?.value === "number" ? comps.profit.value : null,
    profit_line: expl.find((l) => l.startsWith("profit ") || l.startsWith("profit:")) ?? null,
    hack_boost: expl.find((l) => l.startsWith("hack boost")) ?? null,
    x: x ? { suggestion_id: x.suggestionId ?? null, status: f?.suggestion_status ?? null, trust_level: x.trustLevel ?? null, trust_score: x.trustScore ?? null, trust_why: x.trustWhy ?? null,
      payout_model: x.payoutModel ?? null, bond_required: x.bondRequired === true, bond_text: x.bondText ?? null, unverified_link: x.unverifiedLink ?? null, poster: x.posterHandle ?? null, deadline: x.deadline ?? null } : null,
    bond: x?.bondRequired === true ? { text: (x.bondText as string | null) ?? null } : fee && typeof fee.amount === "number" && fee.amount > 0 ? { text: `submission fee or stake of ${fee.amount}` } : null,
    seen_on_x: f?.seen_on_x ?? null,
    hunt: f?.hunt ?? null,
  };
}
