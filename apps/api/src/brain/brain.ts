import { readinessView } from "./readiness.js";
import { renderReadinessTv } from "./readiness-tv.js";
import { HUB_CSP } from "../hub-static.js";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { brainHypotheses } from "./hypothesize.js";
import { z } from "zod";
import { crossEngine, ENGINE_PROFILE_VERSION, engineProfiles, leadChecks, ROUTER_VERSION, routeEngines } from "./engines.js";
import { ledgerInstalled, ledgerOfInvestigation, ledgerSummary, recordAdjudicatedOutcome } from "./ledger.js";
import { ResearchStore, sha256Hex } from "../research-state.js";
import { forgeView } from "./forge/forge.js";
import { libraryView } from "../library/view.js";
import { loopView } from "./loop/loop.js";
import { LEDGER } from "./loop/ledger.generated.js";
import { ACTIVE_DAYS, MIN_REASONING, PROGRESS_DAYS, RECORDS } from "./limits.js";

/**
 * The Brain tab's data (operator token): the truth loop as the records show it. Reading only, except the owner's own verdict on a lead.
 *
 *   Lead -> Challenge -> Reproduction -> Adjudication -> Experience (-> back to Lead)
 *
 * Every number is a count of stored rows; nothing is estimated, simulated or carried over from a previous answer. A stage's STATUS says
 * whether it operates (rows exist, rows are recent); its QUALITY says whether its correctness has been measured, which needs outcomes
 * from a later stage. A stage can be active and unmeasured: both are reported, separately.
 *
 * A lead's standing uses the LATEST evaluation per (lead, evaluator) and the LATEST review per (lead, reviewer), as hypothesis_status
 * does. It is a coarse, per-lead reading for this overview; the evidence tier of an investigation (agentsmith-finding-tier/1) stays the
 * authority on Review and in the dossier. `reproduced` here means the lead's latest foundry-forge evaluation is `supports`. A person's
 * open or disagreeing verdict keeps a lead `unresolved` whatever the tools said, unless a check refuted it.
 */
type Row = Record<string, any>;

export const BRAIN_VERSION = "agentsmith-brain-view/1";
export const STAGES = ["lead", "challenge", "reproduction", "adjudication", "experience"] as const;
export type StageKey = (typeof STAGES)[number];
export type Standing = "confirmed" | "false_positive" | "withdrawn" | "refuted" | "reproduced" | "survived_challenge" | "unresolved" | "unchallenged";
export const STANDINGS: readonly Standing[] = ["confirmed", "false_positive", "withdrawn", "refuted", "reproduced", "survived_challenge", "unresolved", "unchallenged"];
const FORGE = "foundry-forge";
const REPRODUCTION_STEPS = ["specialist_reproduce", "foundry_validate"];

/** One row per lead with its latest challenge, reproduction and human outcomes, and the standing derived from them. */
const LEADS_CTE = `
latest_eval AS (
  SELECT DISTINCT ON (v.hypothesis_id, v.evaluator_id) v.hypothesis_id, v.evaluator_id, v.outcome
    FROM hypothesis_evaluations v JOIN hypothesis_events e ON e.evaluation_id = v.id
   ORDER BY v.hypothesis_id, v.evaluator_id, e.seq DESC
), challenge AS (
  SELECT hypothesis_id, count(*)::int AS n, bool_or(outcome IN ('weakens','contradicts')) AS refuted, bool_or(outcome = 'supports') AS supported
    FROM latest_eval WHERE evaluator_id <> '${FORGE}' GROUP BY hypothesis_id
), forge AS (
  SELECT hypothesis_id, outcome FROM latest_eval WHERE evaluator_id = '${FORGE}'
), latest_human AS (
  SELECT DISTINCT ON (r.hypothesis_id, r.reviewer_id) r.hypothesis_id, r.verdict
    FROM hypothesis_reviews r JOIN hypothesis_events e ON e.review_id = r.id WHERE r.reviewer_kind = 'human'
   ORDER BY r.hypothesis_id, r.reviewer_id, e.seq DESC
), human AS (
  SELECT hypothesis_id, count(*)::int AS n, count(DISTINCT verdict)::int AS distinct_verdicts, min(verdict) AS verdict FROM latest_human GROUP BY hypothesis_id
), withdrawn AS (
  SELECT DISTINCT hypothesis_id FROM hypothesis_events WHERE event_type = 'withdrawn'
), leads AS (
  SELECT h.id, h.created_at, h.workflow_run_id, h.snapshot_id, h.family, h.generator_id, h.generator_kind, h.claim,
         COALESCE(c.n, 0) AS challenges, f.outcome AS forge_outcome, COALESCE(hu.n, 0) AS human_reviews,
         CASE WHEN w.hypothesis_id IS NOT NULL THEN 'withdrawn'
              WHEN hu.n IS NOT NULL AND hu.distinct_verdicts = 1 AND hu.verdict = 'supports' THEN 'confirmed'
              WHEN hu.n IS NOT NULL AND hu.distinct_verdicts = 1 AND hu.verdict = 'rejects' THEN 'false_positive'
              WHEN COALESCE(c.refuted, false) OR f.outcome IN ('weakens','contradicts') THEN 'refuted'
              WHEN hu.n IS NOT NULL THEN 'unresolved'
              WHEN f.outcome = 'supports' THEN 'reproduced'
              WHEN COALESCE(c.supported, false) THEN 'survived_challenge'
              WHEN c.n IS NOT NULL OR f.outcome IS NOT NULL THEN 'unresolved'
              ELSE 'unchallenged' END AS standing
    FROM hypotheses h
    LEFT JOIN challenge c ON c.hypothesis_id = h.id LEFT JOIN forge f ON f.hypothesis_id = h.id
    LEFT JOIN human hu ON hu.hypothesis_id = h.id LEFT JOIN withdrawn w ON w.hypothesis_id = h.id
)`;

const zero = <K extends string>(keys: readonly K[]): Record<K, number> => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);
const count = (rows: Row[], key: string, into: Record<string, number>): Record<string, number> => { for (const r of rows) into[String(r[key])] = Number(r.n); return into; };
const clip = (s: unknown, n = 220): string => { const t = String(s ?? ""); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const recent = (at: string | null, now: number, days = ACTIVE_DAYS): boolean => !!at && now - Date.parse(at) <= days * 86_400_000;
const exists = async (pool: Pool, table: string) => (await pool.query<{ ok: boolean }>("SELECT to_regclass($1) IS NOT NULL AS ok", [`public.${table}`])).rows[0]!.ok;

export interface StageView {
  key: StageKey; index: number; title: string; subtitle: string;
  /** operational state, derived from rows by the rule in `status_rule` */
  status: string; status_rule: string;
  /** rows of this stage, ever, and in the last 24 hours (the only thing the animation shows) */
  records: number; fired_24h: number; last_at: string | null;
  counts: Record<string, number>;
  /** measured correctness: `measured` is false until a later stage has produced outcomes to compare against */
  quality: { measured: boolean; sample: number; text: string };
  items: Array<Record<string, unknown>>;
}

export async function brainView(pool: Pool, now = Date.now()): Promise<Record<string, unknown>> {
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<Row>(sql, params)).rows;

  // ---- leads and where each stands
  const standings = count(await q(`WITH ${LEADS_CTE} SELECT standing, count(*)::int AS n FROM leads GROUP BY standing`), "standing", zero(STANDINGS)) as Record<Standing, number>;
  const totalLeads = STANDINGS.reduce((a, k) => a + standings[k]!, 0);
  const leadMeta = (await q(`SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1,
      count(DISTINCT workflow_run_id)::int AS runs, (SELECT count(DISTINCT hypothesis_id)::int FROM hypothesis_evidence) AS with_evidence FROM hypotheses`))[0]!;
  const sources = await q(`WITH ${LEADS_CTE} SELECT generator_id, generator_kind, count(*)::int AS leads,
      count(*) FILTER (WHERE standing = 'refuted')::int AS refuted, count(*) FILTER (WHERE standing = 'false_positive')::int AS false_positive,
      count(*) FILTER (WHERE standing IN ('survived_challenge','unresolved','unchallenged'))::int AS open,
      count(*) FILTER (WHERE standing = 'reproduced')::int AS reproduced, count(*) FILTER (WHERE standing = 'confirmed')::int AS confirmed
    FROM leads GROUP BY generator_id, generator_kind ORDER BY leads DESC, generator_id LIMIT 30`);
  const analysis = (await q(`SELECT count(*)::int AS targets, COALESCE(sum((output->>'contracts')::numeric), 0)::int AS contracts, COALESCE(sum((output->>'functions')::numeric), 0)::int AS functions,
      COALESCE(sum((output#>>'{non_production_leads_excluded,total}')::numeric), 0)::int AS excluded
    FROM workflow_steps WHERE step_key = 'analyze_structure' AND status = 'succeeded' AND output->>'contracts' ~ '^[0-9]+$' AND output->>'functions' ~ '^[0-9]+$'`))[0]!;
  const leadItems = await q(`WITH ${LEADS_CTE} SELECT l.id, l.claim, l.family, l.generator_id, l.created_at, l.workflow_run_id, l.standing, s.repository,
      (SELECT count(*)::int FROM hypothesis_evidence x WHERE x.hypothesis_id = l.id) AS evidence
    FROM leads l LEFT JOIN repo_snapshots s ON s.id = l.snapshot_id ORDER BY l.created_at DESC, l.id LIMIT ${RECORDS}`);

  // ---- challenge: every recorded evaluation that is not the reproduction evaluator
  const chMeta = (await q(`SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1,
      count(DISTINCT hypothesis_id)::int AS leads FROM hypothesis_evaluations WHERE evaluator_id <> $1`, [FORGE]))[0]!;
  const chLeads = (await q(`WITH ${LEADS_CTE} SELECT count(*) FILTER (WHERE c.refuted)::int AS refuted, count(*) FILTER (WHERE NOT c.refuted AND c.supported)::int AS passed,
      count(*) FILTER (WHERE NOT c.refuted AND NOT c.supported)::int AS unresolved FROM challenge c`))[0]!;
  const blinded = (await q("SELECT count(*)::int AS n FROM hypothesis_reviews WHERE review_mode = 'blinded_independent_assessment'"))[0]!;
  const chItems = await q(`SELECT v.id, v.evaluator_id, v.outcome, v.created_at, v.workflow_run_id, v.hypothesis_id, h.claim, h.family FROM hypothesis_evaluations v
      JOIN hypotheses h ON h.id = v.hypothesis_id WHERE v.evaluator_id <> $1 ORDER BY v.created_at DESC, v.id LIMIT ${RECORDS}`, [FORGE]);

  // ---- reproduction: the reproduction steps and the foundry-forge evaluations they write
  const rpSteps = count(await q("SELECT status, count(*)::int AS n FROM workflow_steps WHERE step_key = ANY($1) GROUP BY status", [REPRODUCTION_STEPS]), "status", {});
  const rpMeta = (await q(`SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1,
      count(*) FILTER (WHERE outcome = 'supports')::int AS supports, count(*) FILTER (WHERE outcome IN ('weakens','contradicts'))::int AS weakens,
      count(*) FILTER (WHERE outcome = 'inconclusive')::int AS inconclusive, count(DISTINCT hypothesis_id)::int AS leads FROM hypothesis_evaluations WHERE evaluator_id = $1`, [FORGE]))[0]!;
  const rpStepMeta = (await q("SELECT count(*)::int AS n, max(created_at) AS last_at FROM workflow_steps WHERE step_key = ANY($1)", [REPRODUCTION_STEPS]))[0]!;
  const rpItems = [
    ...(await q(`SELECT v.id, v.outcome, v.created_at, v.workflow_run_id, v.hypothesis_id, h.claim FROM hypothesis_evaluations v JOIN hypotheses h ON h.id = v.hypothesis_id
        WHERE v.evaluator_id = $1 ORDER BY v.created_at DESC, v.id LIMIT ${RECORDS}`, [FORGE])).map((r) => ({ kind: "forge_evaluation", id: r.id, at: iso(r.created_at), run_id: r.workflow_run_id, lead_id: r.hypothesis_id, outcome: r.outcome, text: clip(r.claim) })),
    ...(await q(`SELECT id, step_key, status, created_at, workflow_run_id FROM workflow_steps WHERE step_key = ANY($1) ORDER BY created_at DESC, id LIMIT ${RECORDS}`, [REPRODUCTION_STEPS]))
      .map((r) => ({ kind: "step", id: r.id, at: iso(r.created_at), run_id: r.workflow_run_id, outcome: r.status, text: r.step_key })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, RECORDS);
  const rpPending = (rpSteps["queued"] ?? 0) + (rpSteps["running"] ?? 0) + (rpSteps["awaiting_approval"] ?? 0);

  // ---- adjudication: human reviews and human withdrawals
  const adMeta = (await q(`SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1,
      count(*) FILTER (WHERE verdict = 'supports')::int AS supports, count(*) FILTER (WHERE verdict = 'rejects')::int AS rejects,
      count(*) FILTER (WHERE verdict IN ('needs_more_evidence','inconclusive'))::int AS open FROM hypothesis_reviews WHERE reviewer_kind = 'human'`))[0]!;
  const wdMeta = (await q("SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1 FROM hypothesis_events WHERE event_type = 'withdrawn'"))[0]!;
  const adItems = [
    ...(await q(`SELECT r.id, r.verdict, r.review_mode, r.created_at, r.workflow_run_id, r.hypothesis_id, h.claim FROM hypothesis_reviews r JOIN hypotheses h ON h.id = r.hypothesis_id
        WHERE r.reviewer_kind = 'human' ORDER BY r.created_at DESC, r.id LIMIT ${RECORDS}`)).map((r) => ({ kind: r.review_mode, id: r.id, at: iso(r.created_at), run_id: r.workflow_run_id, lead_id: r.hypothesis_id, outcome: r.verdict, text: clip(r.claim) })),
    ...(await q(`SELECT e.seq, e.created_at, e.workflow_run_id, e.hypothesis_id, e.reason FROM hypothesis_events e WHERE e.event_type = 'withdrawn' ORDER BY e.seq DESC LIMIT ${RECORDS}`))
      .map((r) => ({ kind: "withdrawal", id: String(r.seq), at: iso(r.created_at), run_id: r.workflow_run_id, lead_id: r.hypothesis_id, outcome: "withdrawn", text: clip(r.reason) })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, RECORDS);
  const adjudicatedLeads = standings.confirmed + standings.false_positive + standings.withdrawn;

  // ---- experience: there is no experience-record store yet; knowledge_items is the only table a lesson could be in
  const exMeta = (await q("SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1 FROM knowledge_items"))[0]!;
  const exTypes = count(await q("SELECT item_type, count(*)::int AS n FROM knowledge_items GROUP BY item_type"), "item_type", {});
  const exItems = (await q(`SELECT id, item_type, title, created_at FROM knowledge_items ORDER BY created_at DESC, id LIMIT ${RECORDS}`))
    .map((r) => ({ kind: r.item_type, id: r.id, at: iso(r.created_at), outcome: null, text: clip(r.title) }));

  // experience records written from owner verdicts (the b1 tables, where installed): stored and linked, never "learned"
  const xr = (await fullVocabulary(pool))
    ? { meta: (await q("SELECT count(*)::int AS n, max(created_at) AS last_at, count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS d1 FROM experience_records"))[0]!,
        labels: count(await q("SELECT label, count(*)::int AS n FROM experience_records GROUP BY label"), "label", {}),
        items: (await q(`SELECT x.id, x.label, x.reproduction, x.lead_class, x.hypothesis_id, x.workflow_run_id, x.created_at FROM experience_records x ORDER BY x.created_at DESC, x.id LIMIT ${RECORDS}`))
          .map((r) => ({ kind: "experience_record", id: r.id, at: iso(r.created_at), outcome: r.label, text: `${r.lead_class}: ${String(r.label).replace(/_/g, " ")}, reproduction ${String(r.reproduction).replace(/_/g, " ")}`, lead_id: r.hypothesis_id, run_id: r.workflow_run_id })) }
    : null;
  const xrN = Number(xr?.meta.n ?? 0); const exN = Number(exMeta.n) + xrN;
  const exLast = [iso(exMeta.last_at), iso(xr?.meta.last_at)].filter(Boolean).sort().pop() ?? null;

  const ledgerNow = await ledgerSummary(pool);
  // ---- the decision ledger as far as it exists: the autopilot's recorded target decisions, including the refusals
  const policy = (await exists(pool, "research_policy_verdicts"))
    ? (await q("SELECT count(*) FILTER (WHERE verdict = 'pass')::int AS pass, count(*) FILTER (WHERE verdict = 'fail')::int AS fail, max(evaluated_at) AS last_at FROM research_policy_verdicts"))[0]!
    : null;

  // ---- progress: each day's leads (UTC) and where they stand now
  const progress = (await q(`WITH ${LEADS_CTE} SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day, count(*)::int AS leads,
      count(*) FILTER (WHERE challenges > 0)::int AS challenged, count(*) FILTER (WHERE standing IN ('refuted','false_positive','withdrawn'))::int AS wrong,
      count(*) FILTER (WHERE standing = 'survived_challenge')::int AS survived_challenge, count(*) FILTER (WHERE standing = 'reproduced')::int AS reproduced,
      count(*) FILTER (WHERE standing = 'confirmed')::int AS confirmed
    FROM leads WHERE created_at > now() - interval '${PROGRESS_DAYS} days' GROUP BY 1 ORDER BY 1`));
  // ---- history: every week since the first lead (UTC, weeks start on Monday), with the running total of verified findings
  const weeks = await q(`WITH ${LEADS_CTE} SELECT to_char(date_trunc('week', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week, count(*)::int AS leads,
      count(*) FILTER (WHERE standing IN ('refuted','false_positive','withdrawn'))::int AS wrong, count(*) FILTER (WHERE standing = 'reproduced')::int AS reproduced,
      count(*) FILTER (WHERE standing = 'confirmed')::int AS confirmed, count(*) FILTER (WHERE standing IN ('confirmed','false_positive'))::int AS adjudicated
    FROM leads GROUP BY 1 ORDER BY 1`);
  const lessonsByWeek = count(await q("SELECT to_char(date_trunc('week', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week, count(*)::int AS n FROM knowledge_items GROUP BY 1"), "week", {});
  let runVerified = 0, runConfirmed = 0, runLessons = 0;
  const history = weeks.map((r) => { const verified = Number(r.reproduced) + Number(r.confirmed); runVerified += verified; runConfirmed += Number(r.confirmed); runLessons += lessonsByWeek[r.week] ?? 0;
    return { week: r.week, leads: Number(r.leads), wrong: Number(r.wrong), verified, reproduced: Number(r.reproduced), confirmed: Number(r.confirmed), adjudicated: Number(r.adjudicated),
      cumulative_verified: runVerified, cumulative_confirmed: runConfirmed, cumulative_lessons: runLessons }; }).slice(-52);
  const lessonsByDay = count(await q(`SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day, count(*)::int AS n FROM knowledge_items WHERE created_at > now() - interval '${PROGRESS_DAYS} days' GROUP BY 1`), "day", {});

  const leadLast = iso(leadMeta.last_at), chLast = iso(chMeta.last_at);
  const rpLast = [iso(rpMeta.last_at), iso(rpStepMeta.last_at)].filter(Boolean).sort().pop() ?? null;
  const adLast = [iso(adMeta.last_at), iso(wdMeta.last_at)].filter(Boolean).sort().pop() ?? null;
  const resolved = standings.refuted + standings.false_positive + standings.withdrawn + standings.reproduced + standings.confirmed;
  const pct = (a: number, b: number) => `${a} of ${b}`;

  const stages: StageView[] = [
    { key: "lead", index: 1, title: "Lead", subtitle: "Hypotheses and evidence",
      status: totalLeads === 0 ? "no_records" : recent(leadLast, now) ? "active" : "idle",
      status_rule: `active: a lead was stored in the last ${ACTIVE_DAYS} days; idle: leads exist, none that recent; no_records: none stored`,
      records: totalLeads, fired_24h: Number(leadMeta.d1), last_at: leadLast,
      counts: { leads: totalLeads, with_evidence: Number(leadMeta.with_evidence), runs: Number(leadMeta.runs), sources: sources.length, non_production_excluded: Number(analysis.excluded) },
      quality: adjudicatedLeads > 0
        ? { measured: true, sample: adjudicatedLeads, text: `${pct(standings.confirmed, adjudicatedLeads)} adjudicated leads were confirmed by a person` }
        : { measured: false, sample: 0, text: resolved ? `Unmeasured: no lead has a human verdict. ${pct(standings.refuted, totalLeads)} were refuted by a later check, which measures noise, not accuracy.` : "Unmeasured: no lead has an outcome yet." },
      items: leadItems.map((r) => ({ kind: r.family, id: r.id, at: iso(r.created_at), run_id: r.workflow_run_id, lead_id: r.id, outcome: r.standing, text: clip(r.claim), source: r.generator_id, repository: r.repository ?? null, evidence: Number(r.evidence) })) },
    { key: "challenge", index: 2, title: "Challenge", subtitle: "Independent verification",
      status: Number(chMeta.n) === 0 ? "no_records" : Number(blinded.n) === 0 ? "limited" : recent(chLast, now) ? "active" : "idle",
      status_rule: "limited: only deterministic validators have challenged leads (no blinded independent review is recorded); active/idle as for leads; no_records: no evaluation stored",
      records: Number(chMeta.n), fired_24h: Number(chMeta.d1), last_at: chLast,
      counts: { evaluations: Number(chMeta.n), leads_challenged: Number(chMeta.leads), passed: Number(chLeads.passed), refuted: Number(chLeads.refuted), unresolved: Number(chLeads.unresolved),
        not_challenged: totalLeads - Number(chMeta.leads), blinded_independent_reviews: Number(blinded.n) },
      quality: { measured: false, sample: 0, text: Number(rpMeta.leads) + adjudicatedLeads > 0
        ? "Unmeasured: challenge verdicts have not been compared with reproduction or human outcomes yet."
        : "Unmeasured: no challenged lead has been reproduced or adjudicated, so there is nothing to check a verdict against." },
      items: chItems.map((r) => ({ kind: r.family, id: r.id, at: iso(r.created_at), run_id: r.workflow_run_id, lead_id: r.hypothesis_id, outcome: r.outcome, text: clip(r.claim), source: r.evaluator_id })) },
    { key: "reproduction", index: 3, title: "Reproduction", subtitle: "Foundry execution",
      status: Number(rpStepMeta.n) + Number(rpMeta.n) === 0 ? "not_operational" : rpPending > 0 ? "pending" : recent(rpLast, now) ? "active" : "idle",
      status_rule: "not_operational: no reproduction step and no foundry-forge evaluation has ever been recorded; pending: a reproduction step is queued or running; active/idle as for leads",
      records: Number(rpMeta.n), fired_24h: Number(rpMeta.d1), last_at: rpLast,
      counts: { attempts: Number(rpStepMeta.n), leads_tested: Number(rpMeta.leads), reproduced: Number(rpMeta.supports), refuted_by_test: Number(rpMeta.weakens), failed_or_inconclusive: Number(rpMeta.inconclusive),
        steps_failed: rpSteps["failed"] ?? 0, pending: rpPending },
      quality: { measured: false, sample: 0, text: Number(rpMeta.n) ? "Unmeasured: no reproduction has been checked against a human verdict." : "Nothing to measure: no reproduction has run." },
      items: rpItems },
    { key: "adjudication", index: 4, title: "Adjudication", subtitle: "Human verdicts",
      status: Number(adMeta.n) + Number(wdMeta.n) === 0 ? "awaiting_outcomes" : recent(adLast, now) ? "active" : "idle",
      status_rule: "awaiting_outcomes: no human review or withdrawal is recorded; active/idle as for leads",
      records: Number(adMeta.n) + Number(wdMeta.n), fired_24h: Number(adMeta.d1) + Number(wdMeta.d1), last_at: adLast,
      counts: { human_reviews: Number(adMeta.n), confirmed: standings.confirmed, false_positives: standings.false_positive, withdrawn: standings.withdrawn,
        unresolved: Number(adMeta.open), awaiting_a_person: standings.reproduced + standings.survived_challenge },
      quality: { measured: false, sample: Number(adMeta.n), text: "Human verdicts are the reference the other stages are measured against; they are not themselves scored." },
      items: adItems },
    { key: "experience", index: 5, title: "Experience", subtitle: "Verified learning records",
      status: exN === 0 ? "not_learning" : "storing_only",
      status_rule: "not_learning: nothing is stored; storing_only: records are stored but no model or policy has measurably improved from them (there is no promotion record, so this stage cannot yet read as learning)",
      records: exN, fired_24h: Number(exMeta.d1) + Number(xr?.meta.d1 ?? 0), last_at: exLast,
      counts: { records_stored: exN, ...exTypes, ...(xr ? xr.labels : {}), linked_to_an_investigation: xrN, used_for_calibration: 0, improvements_measured: 0, adjudicated_outcomes_to_learn_from: adjudicatedLeads },
      quality: { measured: false, sample: 0, text: "Storing a record is not learning. Learning is a model or policy that measurably improved because of stored records: none has. No calibration baseline exists and no learned component is in use." },
      items: [...(xr?.items ?? []), ...exItems].slice(0, RECORDS) },
  ];

  return {
    version: BRAIN_VERSION, generated_at: new Date(now).toISOString(), window_hours: 24,
    summary: {
      knows: { targets_analysed: Number(analysis.targets), contracts: Number(analysis.contracts), functions: Number(analysis.functions) },
      suspects: { open_leads: standings.unchallenged + standings.unresolved + standings.survived_challenge, unchallenged: standings.unchallenged, unresolved: standings.unresolved, survived_challenge: standings.survived_challenge },
      verified: { total: standings.reproduced + standings.confirmed, reproduced: standings.reproduced, confirmed_by_a_person: standings.confirmed },
      wrong: { total: standings.refuted + standings.false_positive + standings.withdrawn, refuted_by_a_check: standings.refuted, false_positives: standings.false_positive, withdrawn: standings.withdrawn,
        non_production_leads_excluded: Number(analysis.excluded), missed_vulnerabilities: null, missed_note: "Misses cannot be counted yet: no target has an independently known answer recorded against it." },
      learned: { stored: exN, improvements_measured: 0, note: "Stored counts records kept. Improvements counts models or policies that measurably got better because of them; there is no promotion record, so it is zero." },
    },
    standings, stages,
    /** edge i carries what moved from stage i to stage i+1 in the last 24 hours; the last edge is the feedback from experience to new leads */
    flow: [
      { from: "lead", to: "challenge", fired_24h: Number(chMeta.d1), ever: Number(chMeta.n) },
      { from: "challenge", to: "reproduction", fired_24h: Number(rpMeta.d1), ever: Number(rpMeta.n) },
      { from: "reproduction", to: "adjudication", fired_24h: Number(adMeta.d1) + Number(wdMeta.d1), ever: Number(adMeta.n) + Number(wdMeta.n) },
      { from: "adjudication", to: "experience", fired_24h: Number(exMeta.d1) + Number(xr?.meta.d1 ?? 0), ever: exN },
      { from: "experience", to: "lead", fired_24h: 0, ever: 0, note: "No learned feedback path exists." },
    ],
    sources: sources.map((r) => ({ source: r.generator_id, kind: r.generator_kind, leads: Number(r.leads), refuted: Number(r.refuted), false_positive: Number(r.false_positive), open: Number(r.open), reproduced: Number(r.reproduced), confirmed: Number(r.confirmed) })),
    ledger: { target_decisions: policy ? { recorded: true, approved: Number(policy.pass), refused: Number(policy.fail), last_at: iso(policy.last_at) } : { recorded: false, approved: 0, refused: 0, last_at: null },
      predictions_recorded: Number(ledgerNow["predictions_recorded"] ?? 0), decisions: ledgerNow,
      note: ledgerNow["installed"] ? "Decisions are recorded before each action; see each lead's trace for the record and its outcome." : "Only the autopilot's target decisions are recorded today. Predictions made before an outcome is known are not recorded: the decision ledger is not installed." },
    progress: progress.map((r) => ({ day: r.day, leads: Number(r.leads), challenged: Number(r.challenged), wrong: Number(r.wrong), survived_challenge: Number(r.survived_challenge), reproduced: Number(r.reproduced), confirmed: Number(r.confirmed), lessons: lessonsByDay[r.day] ?? 0 })),
    history,
    engine_calibration: await engineCalibration(pool),
    brain_hypotheses: await brainHypotheses(pool),
    links: { sentinel: "#/engines", review: "#/review" },
  };
}

/**
 * Human adjudication (the fourth stage). The owner's verdict on a lead is stored as a human review in disclosed-adjudication mode
 * (0007), append-only: a later verdict by the same person supersedes the earlier one for the lead's standing, and both stay on record.
 * The four verdicts below are the ones the applied schema can hold. "Out of scope", "valid issue, wrong severity" and "duplicate" need
 * a new table (a migration, which needs the owner's approval) and are refused here by name rather than squeezed into another verdict.
 */
export const VERDICTS = { confirmed: "supports", false_positive: "rejects", insufficient_evidence: "needs_more_evidence", unresolved: "inconclusive" } as const;
export type Verdict = keyof typeof VERDICTS;
export const VERDICTS_NOT_YET = ["out_of_scope", "valid_wrong_severity", "duplicate"] as const;
export const ADJUDICATOR = "owner";
const FULL_SAW = { claim: true, evidence_spans: true, generator_rationale: true, generator_identity: true, prior_evaluations: true, prior_reviews: true };
export const SEVERITIES = ["critical", "high", "medium", "low", "informational"] as const;
/** The full vocabulary is storable only where the b1 tables are installed (a draft until the owner approves the migration). */
export const fullVocabulary = (pool: Pool) => exists(pool, "lead_verdicts").then(async (a) => a && (await exists(pool, "experience_records")));
export const adjudicationVocabulary = (full = false) => full
  ? { available: [...Object.keys(VERDICTS), ...VERDICTS_NOT_YET], not_yet: [] as string[], severities: [...SEVERITIES], note: "" }
  : { available: Object.keys(VERDICTS), not_yet: [...VERDICTS_NOT_YET], severities: [...SEVERITIES],
      note: "Out of scope, valid with a different severity, and duplicate cannot be stored yet: they need a new table, which is a migration awaiting the owner's approval." };

export type FullVerdict = Verdict | (typeof VERDICTS_NOT_YET)[number];
export interface VerdictInput { verdict: FullVerdict; reasoning: string; severity_reported?: string | undefined; severity_judged?: string | undefined; duplicate_of_lead?: string | undefined; duplicate_of_reference?: string | undefined; scope_basis?: string | undefined }
const LABEL: Record<FullVerdict, string> = { confirmed: "true_positive", false_positive: "false_positive", insufficient_evidence: "unresolved", unresolved: "unresolved", out_of_scope: "out_of_scope", valid_wrong_severity: "severity_disagreement", duplicate: "duplicate" };
/** What the base tables record for each verdict, so every existing reader keeps working: a review, or a withdrawal. */
const BASE: Record<FullVerdict, "supports" | "rejects" | "needs_more_evidence" | "inconclusive" | "withdraw"> = { ...VERDICTS, valid_wrong_severity: "supports", out_of_scope: "withdraw", duplicate: "withdraw" };

/**
 * Records the owner's verdict. The input hash binds it to the lead's history as it stood (its last event) when the verdict was given.
 * Where the b1 tables are installed, the verdict is also stored in the full vocabulary and ONE experience record is written from it,
 * linked to the investigation, with what each participant had recorded on the lead. That record is stored experience, not learning.
 */
export async function adjudicate(pool: Pool, leadId: string, input: Verdict | VerdictInput, reasoningArg?: string): Promise<{ review_id: string | null; verdict_id: string | null; experience_id: string | null } | null> {
  const v: VerdictInput = typeof input === "string" ? { verdict: input, reasoning: reasoningArg ?? "" } : input;
  const lead = (await pool.query<Row>("SELECT h.id, h.workflow_run_id, h.family, h.generator_id, h.generator_version, (SELECT max(seq) FROM hypothesis_events e WHERE e.hypothesis_id = h.id)::text AS seq FROM hypotheses h WHERE h.id = $1", [leadId])).rows[0];
  if (!lead) return null;
  const full = await fullVocabulary(pool); const base = BASE[v.verdict];
  if (!full && !(v.verdict in VERDICTS)) throw new Error("verdict_not_storable_yet");
  // read what stood BEFORE the verdict: the contributions the experience record keeps
  const evals = (await pool.query<Row>(`SELECT DISTINCT ON (v.evaluator_id) v.evaluator_id, v.evaluator_version, v.outcome FROM hypothesis_evaluations v JOIN hypothesis_events e ON e.evaluation_id = v.id WHERE v.hypothesis_id = $1 ORDER BY v.evaluator_id, e.seq DESC`, [leadId])).rows;
  const store = new ResearchStore(pool); let review_id: string | null = null;
  if (base === "withdraw") await store.withdraw(ADJUDICATOR, leadId, `${v.verdict.replace(/_/g, " ")}: ${v.reasoning}`.slice(0, 2000));
  else review_id = await store.recordReview({ kind: "operator", operatorId: ADJUDICATOR }, { hypothesisId: leadId, reviewerKind: "human", reviewerId: ADJUDICATOR,
    mode: "disclosed_adjudication", reviewerSaw: FULL_SAW, inputSha256: sha256Hex(`${leadId}:${lead.seq ?? "0"}`), verdict: base, rationale: v.reasoning });
  if (!full) { await recordAdjudicatedOutcome(pool, leadId, v.verdict, `Owner verdict: ${v.verdict.replace(/_/g, " ")}.`); return { review_id, verdict_id: null, experience_id: null }; }
  const forge = evals.find((e) => e.evaluator_id === FORGE);
  const contributions = [{ stage: "lead", engine: lead.generator_id, version: lead.generator_version, outcome: "raised" },
    ...evals.map((e) => ({ stage: e.evaluator_id === FORGE ? "reproduction" : "challenge", engine: e.evaluator_id, version: e.evaluator_version, outcome: e.outcome }))];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const verdict_id = (await client.query<{ id: string }>(`INSERT INTO lead_verdicts (hypothesis_id, verdict, review_id, severity_reported, severity_judged, duplicate_of_hypothesis, duplicate_of_reference, scope_basis, reasoning, adjudicator)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [leadId, v.verdict, review_id, v.severity_reported ?? null, v.severity_judged ?? null, v.duplicate_of_lead ?? null, v.duplicate_of_reference ?? null, v.scope_basis ?? null, v.reasoning, ADJUDICATOR])).rows[0]!.id;
    const experience_id = (await client.query<{ id: string }>(`INSERT INTO experience_records (workflow_run_id, hypothesis_id, verdict_id, label, reproduction, lead_class, contributions) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id`,
      [lead.workflow_run_id, leadId, verdict_id, LABEL[v.verdict], !forge ? "not_attempted" : forge.outcome === "supports" ? "reproduced" : "failed_reproduction", lead.family, JSON.stringify(contributions)])).rows[0]!.id;
    await client.query("COMMIT");
    await recordAdjudicatedOutcome(pool, leadId, v.verdict, `Owner verdict: ${v.verdict.replace(/_/g, " ")}.`);
    return { review_id, verdict_id, experience_id };
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

/** The engines a run can carry, in the words the hub uses. A key absent from a run's steps was not run on that investigation. */
/**
 * What the Brain knows about its engines: one profile each (declared, measured, development, production: never blended), the routing
 * rule's choice for an unattended run on this machine, and how often producers flagged the same function. No reliability figure is
 * shown for an engine and class until the sufficiency rule is met; the count of such cells is reported so the gap stays visible.
 */
export async function engineCalibration(pool: Pool): Promise<Record<string, unknown>> {
  const profiles = await engineProfiles(pool);
  const cells = profiles.flatMap((p) => p.by_class);
  return {
    version: ENGINE_PROFILE_VERSION, profiles,
    reliability: { cells: cells.length, measured: cells.filter((c) => c.reliability !== "NOT MEASURED").length, adjudicated_outcomes: cells.reduce((n, c) => n + c.adjudicated.n, 0),
      rule: "a rate is shown for an engine and class only at n >= 30 adjudicated outcomes from >= 5 codebases under blind exposure (Sentinel plan SUFF-1); otherwise NOT MEASURED" },
    router: { version: ROUTER_VERSION, learned: false, unattended_run_here: routeEngines({ solidityProductionSource: true, approvedStages: ["analyze_structure", "challenge_leads"], unattended: true }, profiles),
      note: "A fixed rule set. It chooses among the stages an approval covers and cannot add one. Whether its choices are better than running everything is NOT MEASURED." },
    cross_engine: await crossEngine(pool),
  };
}

const ENGINE_STEPS: Array<{ key: string; engine: string; why_absent: string }> = [
  { key: "acquire_repository", engine: "Source acquisition", why_absent: "the run has no acquisition step" },
  { key: "acquire_dependencies", engine: "Dependency acquisition", why_absent: "not requested for this run" },
  { key: "analyze_structure", engine: "Structural analysis", why_absent: "not requested for this run" },
  { key: "slither_scan", engine: "Slither", why_absent: "not requested for this run (Slither is not in the production image)" },
  { key: "challenge_leads", engine: "Independent challenge", why_absent: "not requested for this run" },
  { key: "apex_shadow", engine: "APEX (measurement only)", why_absent: "not approved for this target" },
  { key: "specialist_review", engine: "AI specialists", why_absent: "no specialist review was requested" },
  { key: "specialist_reproduce", engine: "Reproduction test author", why_absent: "no reproduction round was decided for this run" },
  { key: "foundry_validate", engine: "Foundry", why_absent: "no reproduction round was decided for this run" },
  { key: "build_dossier", engine: "Dossier", why_absent: "not requested for this run" },
];

/**
 * The decisions recorded for one investigation, oldest first: why the target was taken (the policy's verdict with every rule and the
 * score it ranked by, or the person's approval), which engines ran and which did not, and any decision to reproduce. Only stored rows;
 * a decision nobody recorded is not reconstructed.
 */
export async function investigationDecisions(pool: Pool, runId: string, leadId?: string): Promise<{ target: Row | null; engines: Row[]; continuations: Row[]; ledger: Row[]; ledger_installed: boolean; predictions_recorded: number; note: string }> {
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<Row>(sql, params)).rows;
  let target: Row | null = null;
  if (await exists(pool, "research_run_approvals")) {
    const d = (await q(`SELECT d.id, d.kind, d.decision, d.decided_by_kind, d.decided_by, d.decided_at, d.repository, d.commit_binding, d.stages FROM research_run_approvals a JOIN research_target_decisions d ON d.id = a.decision_id WHERE a.workflow_run_id = $1`, [runId]))[0];
    if (d) {
      const v = (await exists(pool, "research_policy_verdicts")) ? (await q("SELECT policy_version, verdict, rules, research_score, score_components, commit_sha, evaluated_at FROM research_policy_verdicts WHERE decision_id = $1", [d.id]))[0] : undefined;
      target = { decision_id: d.id, at: iso(d.decided_at), decided_by: d.decided_by, decided_by_kind: d.decided_by_kind, decision: d.decision, kind: d.kind, repository: d.repository, commit_binding: d.commit_binding, stages_approved: d.stages,
        policy: v ? { version: v.policy_version, verdict: v.verdict, commit: v.commit_sha, research_score: Number(v.research_score), score_components: v.score_components,
          rules: (Array.isArray(v.rules) ? v.rules : []).map((r: Row) => ({ rule: String(r.rule ?? r.id ?? ""), pass: r.passed === true, detail: clip(r.detail ?? r.reason ?? "", 300) })) } : null };
    }
  }
  const steps = await q("SELECT step_key, status, started_at, completed_at FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [runId]);
  const by = new Map(steps.map((r) => [String(r.step_key), r]));
  const engines = ENGINE_STEPS.map((e) => { const r = by.get(e.key); return r
    ? { engine: e.engine, step: e.key, ran: true, status: r.status, seconds: r.started_at && r.completed_at ? Math.round((Date.parse(r.completed_at) - Date.parse(r.started_at)) / 100) / 10 : null }
    : { engine: e.engine, step: e.key, ran: false, status: "not_run", reason: e.why_absent }; });
  const continuations = (await q("SELECT actor, reason, payload, created_at FROM audit_events WHERE entity_type = 'workflow_run' AND entity_id = $1 AND action = 'research_run.continued' ORDER BY created_at", [runId]))
    .map((r) => ({ at: iso(r.created_at), by: r.actor, what: clip(r.reason, 300), decision_id: r.payload?.decision_id ?? null, leads: Array.isArray(r.payload?.hypothesis_ids) ? r.payload.hypothesis_ids.length : null }));
  const installed = await ledgerInstalled(pool); const ledger = installed ? await ledgerOfInvestigation(pool, runId, leadId) : [];
  return { target, engines, continuations, ledger, ledger_installed: installed, predictions_recorded: ledger.filter((d) => d.before.prediction !== null).length,
    note: !installed ? "The decision ledger is not installed: no prediction, expected cost or list of considered alternatives is recorded before an action. What is here is what was stored: the target decision, the engines that ran or did not, and reproduction decisions."
      : ledger.length === 0 ? "The decision ledger is installed, but this investigation was decided before it existed: nothing is back-filled."
      : "Ledger records were written before each action; outcomes and explanations were written afterwards and are shown separately." };
}

/**
 * One lead followed through the loop by its id: the claim and its evidence, every challenge, every reproduction record, every human
 * verdict, and the experience written from it. A stage with nothing recorded for this lead is an empty list, never a guess.
 */
export async function leadTrace(pool: Pool, id: string): Promise<Record<string, unknown> | null> {
  const q = async (sql: string, params: unknown[] = []) => (await pool.query<Row>(sql, params)).rows;
  const l = (await q(`WITH ${LEADS_CTE} SELECT l.*, h.generator_version, h.rationale, s.repository, s.commit_sha FROM leads l JOIN hypotheses h ON h.id = l.id LEFT JOIN repo_snapshots s ON s.id = l.snapshot_id WHERE l.id = $1`, [id]))[0];
  if (!l) return null;
  const spans = await q("SELECT e.path, e.line_start, e.line_end, x.role FROM hypothesis_evidence x JOIN evidence_spans e ON e.id = x.span_id WHERE x.hypothesis_id = $1 ORDER BY x.role, e.path, e.line_start", [id]);
  const evals = await q(`SELECT v.id, v.evaluator_id, v.evaluator_version, v.outcome, v.rationale, v.created_at, e.seq FROM hypothesis_evaluations v
      JOIN hypothesis_events e ON e.evaluation_id = v.id WHERE v.hypothesis_id = $1 ORDER BY e.seq`, [id]);
  const steps = await q("SELECT id, step_key, status, created_at, completed_at FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = ANY($2) ORDER BY sequence", [l.workflow_run_id, REPRODUCTION_STEPS]);
  const reviews = await q(`SELECT r.id, r.reviewer_kind, r.reviewer_id, r.review_mode, r.verdict, r.rationale, r.created_at, e.seq FROM hypothesis_reviews r
      JOIN hypothesis_events e ON e.review_id = r.id WHERE r.hypothesis_id = $1 ORDER BY e.seq`, [id]);
  const withdrawals = await q("SELECT seq, actor_id, reason, created_at FROM hypothesis_events WHERE hypothesis_id = $1 AND event_type = 'withdrawn' ORDER BY seq", [id]);
  const full = await fullVocabulary(pool);
  const experience = full ? (await q("SELECT id, verdict_id, label, reproduction, lead_class, contributions, created_at FROM experience_records WHERE hypothesis_id = $1 ORDER BY created_at, id", [id]))
    .map((r) => ({ id: r.id, at: iso(r.created_at), by: "owner verdict", kind: "experience_record", outcome: r.label, verdict_id: r.verdict_id, reproduction: r.reproduction, class: r.lead_class, contributions: r.contributions,
      text: `Stored: ${r.lead_class}, reproduction ${String(r.reproduction).replace(/_/g, " ")}. Recorded on this lead before the verdict: ${(r.contributions as Array<{ stage: string; engine: string; outcome: string }>).map((c) => `${c.engine} (${c.stage}: ${c.outcome})`).join("; ")}.` })) : [];
  const verdicts = full ? await q("SELECT id, verdict, review_id, severity_reported, severity_judged, duplicate_of_hypothesis, duplicate_of_reference, scope_basis, reasoning, adjudicator, created_at FROM lead_verdicts WHERE hypothesis_id = $1 ORDER BY created_at, id", [id]) : [];
  const viaVerdict = new Set(verdicts.map((r) => r.review_id).filter(Boolean));
  const detail = (r: Row) => [r.severity_judged ? `Judged severity: ${r.severity_judged}${r.severity_reported ? ` (reported ${r.severity_reported})` : ""}.` : "", r.duplicate_of_hypothesis ? `Duplicate of lead ${r.duplicate_of_hypothesis}.` : "", r.duplicate_of_reference ? `Duplicate of ${r.duplicate_of_reference}.` : "", r.scope_basis ? `Scope basis: ${r.scope_basis}.` : ""].filter(Boolean).join(" ");
  const ev = (r: Row) => ({ id: r.id, at: iso(r.created_at), by: r.evaluator_id, version: r.evaluator_version, outcome: r.outcome, text: clip(r.rationale, 600) });
  return {
    version: BRAIN_VERSION, investigation_id: l.workflow_run_id, lead_id: l.id, standing: l.standing,
    lead: { at: iso(l.created_at), claim: l.claim, rationale: clip(l.rationale, 1200), class: l.family, by: l.generator_id, by_kind: l.generator_kind, version: l.generator_version,
      repository: l.repository ?? null, commit: l.commit_sha ?? null, evidence: spans.map((s) => ({ path: s.path, from: Number(s.line_start), to: Number(s.line_end), role: s.role })) },
    challenge: evals.filter((r) => r.evaluator_id !== FORGE).map(ev),
    reproduction: { evaluations: evals.filter((r) => r.evaluator_id === FORGE).map(ev),
      steps: steps.map((r) => ({ id: r.id, key: r.step_key, status: r.status, at: iso(r.created_at), completed_at: iso(r.completed_at) })) },
    adjudication: [...verdicts.map((r) => ({ id: r.id, at: iso(r.created_at), by: r.adjudicator, kind: "owner_verdict", outcome: r.verdict, text: clip(`${r.reasoning} ${detail(r)}`.trim(), 700) })),
      ...reviews.filter((r) => r.reviewer_kind === "human" && !viaVerdict.has(r.id)).map((r) => ({ id: r.id, at: iso(r.created_at), by: r.reviewer_id, kind: r.review_mode, outcome: r.verdict, text: clip(r.rationale, 600) })),
      ...withdrawals.map((r) => ({ id: String(r.seq), at: iso(r.created_at), by: r.actor_id, kind: "withdrawal", outcome: "withdrawn", text: clip(r.reason, 600) }))].sort((a, b) => String(a.at).localeCompare(String(b.at))),
    other_reviews: reviews.filter((r) => r.reviewer_kind !== "human").map((r) => ({ id: r.id, at: iso(r.created_at), by: r.reviewer_id, kind: r.review_mode, outcome: r.verdict, text: clip(r.rationale, 600) })),
    decisions: await investigationDecisions(pool, l.workflow_run_id, id),
    independent_checks: leadChecks({ generatorKind: String(l.generator_kind), generatorId: String(l.generator_id), family: String(l.family) }, await engineProfiles(null)),
    cross_engine_in_this_investigation: await crossEngine(pool, l.workflow_run_id),
    adjudication_vocabulary: adjudicationVocabulary(full),
    experience: full
      ? { records: experience, linked: experience.length > 0, note: experience.length ? "Stored from the owner's verdict. Nothing reads these records to change behaviour yet: stored experience, not learning." : "No verdict has been given on this lead, so there is no experience record." }
      : { records: [], linked: false, note: "No experience record can be linked to a lead yet: the experience store is not installed." },
  };
}

export function registerBrainRoutes(app: FastifyInstance, pool: Pool | undefined): void {
  // The Forge: lessons, loops, weaknesses, proposals, candidates and their qualification, all derived from committed records. Read-only.
  app.get("/v1/brain/forge", async (_request, reply) => { reply.header("cache-control", "no-store"); return forgeView(); });
  // the self-improvement loop, derived from the committed loop ledger (read-only; nothing promotes)
  app.get("/v1/loop", async (_request, reply) => { reply.header("cache-control", "no-store"); return loopView(LEDGER); });
  app.get("/v1/brain/library", async (_request, reply) => { reply.header("cache-control", "no-store"); return libraryView(); });
  // readiness to go live: eight gates read from committed files (eval/loop/READINESS-GATES.md); never set by hand
  app.get("/v1/brain/readiness", async (_request, reply) => { reply.header("cache-control", "no-store"); return readinessView(); });
  // the same reading as a plain, no-JavaScript page for an old TV browser (Grok #27); behind the bearer token like /v1
  app.get("/hub/readiness", async (_request, reply) => {
    reply.header("content-security-policy", HUB_CSP).header("x-content-type-options", "nosniff").header("referrer-policy", "no-referrer").header("cache-control", "no-store");
    return reply.type("text/html; charset=utf-8").send(renderReadinessTv(readinessView()));
  });
  app.get("/v1/brain", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    return brainView(pool);
  });
  app.get("/v1/brain/leads/:id", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    const p = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_id" });
    return (await leadTrace(pool, p.data.id)) ?? reply.code(404).send({ error: "not_found" });
  });
  // The only write routes of the Brain: the owner's own verdict on a lead, and the owner's withdrawal of one. Append-only.
  const text = (min: number) => z.string().trim().min(min).max(4000);
  app.post("/v1/brain/leads/:id/adjudication", async (request, reply) => {
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    const p = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_id" });
    const full = await fullVocabulary(pool);
    const named = (request.body as { verdict?: unknown } | null)?.verdict;
    if (!full && typeof named === "string" && (VERDICTS_NOT_YET as readonly string[]).includes(named)) return reply.code(409).send({ error: "verdict_not_storable_yet", message: adjudicationVocabulary().note });
    const sev = z.enum(SEVERITIES).optional();
    const b = z.object({ verdict: z.enum(["confirmed", "false_positive", "insufficient_evidence", "unresolved", ...(full ? VERDICTS_NOT_YET : [])] as [FullVerdict, ...FullVerdict[]]), reasoning: text(MIN_REASONING),
      severity_reported: sev, severity_judged: sev, duplicate_of_lead: z.string().uuid().optional(), duplicate_of_reference: z.string().trim().min(3).max(500).optional(), scope_basis: z.string().trim().min(3).max(2000).optional() }).strict()
      .superRefine((d, c) => {
        const bad = (message: string) => c.addIssue({ code: z.ZodIssueCode.custom, message });
        if ((d.verdict === "valid_wrong_severity") !== (d.severity_judged !== undefined)) bad("severity_judged goes with valid_wrong_severity, and only with it");
        if (d.severity_reported !== undefined && d.verdict !== "valid_wrong_severity") bad("severity_reported goes only with valid_wrong_severity");
        if ((d.verdict === "duplicate") !== ((d.duplicate_of_lead !== undefined) !== (d.duplicate_of_reference !== undefined)) || (d.verdict !== "duplicate" && (d.duplicate_of_lead ?? d.duplicate_of_reference) !== undefined)) bad("a duplicate names exactly one of duplicate_of_lead and duplicate_of_reference; no other verdict names either");
        if (d.duplicate_of_lead === p.data.id) bad("a lead cannot be a duplicate of itself");
        if ((d.verdict === "out_of_scope") !== (d.scope_basis !== undefined)) bad("scope_basis goes with out_of_scope, and only with it");
      }).safeParse(request.body ?? {});
    if (!b.success) return reply.code(400).send({ error: "invalid_request", message: b.error.issues.find((i) => i.code === "custom")?.message ?? `give a verdict (${adjudicationVocabulary(full).available.join(", ")}) and your reasoning (at least 10 characters)` });
    if (b.data.duplicate_of_lead && !(await pool.query("SELECT 1 FROM hypotheses WHERE id = $1", [b.data.duplicate_of_lead])).rows[0]) return reply.code(400).send({ error: "invalid_request", message: "duplicate_of_lead is not a known lead" });
    const done = await adjudicate(pool, p.data.id, b.data);
    if (!done) return reply.code(404).send({ error: "not_found" });
    return reply.code(201).send({ ...done, verdict: b.data.verdict, adjudicator: ADJUDICATOR, trace: await leadTrace(pool, p.data.id) });
  });
  app.post("/v1/brain/leads/:id/withdrawal", async (request, reply) => {
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    const p = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!p.success) return reply.code(400).send({ error: "invalid_id" });
    const b = z.object({ reason: text(3).pipe(z.string().max(2000)) }).strict().safeParse(request.body ?? {});
    if (!b.success) return reply.code(400).send({ error: "invalid_request", message: "give a reason (3 to 2000 characters)" });
    if (!(await pool.query("SELECT 1 FROM hypotheses WHERE id = $1", [p.data.id])).rows[0]) return reply.code(404).send({ error: "not_found" });
    await new ResearchStore(pool).withdraw(ADJUDICATOR, p.data.id, b.data.reason);
    return reply.code(201).send({ withdrawn: true, adjudicator: ADJUDICATOR, trace: await leadTrace(pool, p.data.id) });
  });
}
