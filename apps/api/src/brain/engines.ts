import type { Pool } from "pg";
import { analysisIdentity, evaluationRelation, PARSER_FAMILY, type EvaluationRelation } from "../analysis-identity.js";
import { availability, CAPABILITIES, SLITHER_DETECTOR_CLASS, type Capability } from "../engine/capabilities.js";
import { COMPONENTS, type ComponentDef } from "../engine-evaluation/catalogue.js";
import { DEV_BASELINE, DEV_BASELINE_KEY } from "../engine-evaluation/dev-baseline.generated.js";
import { REGISTRY } from "../engine-evaluation/registry.generated.js";
import { suff1 } from "../engine-evaluation/stats.js";

/**
 * What the Brain knows about each of its engines, and the first rule by which it chooses between them.
 *
 * A profile joins four kinds of statement and never blends them:
 *   declared     what the engine's own definition says it covers and how it fails (engine/capabilities.ts, the catalogue)
 *   measured     registered measurements from committed evaluation records (the evidence registry), each with its set and exposure
 *   development  the per-engine development baseline on one public repository (eval/dev/engine-baseline-nssc-1): observations, tuned
 *   production   what this database has stored: steps run, leads, challenge outcomes, the owner's verdicts
 *
 * Reliability is conditional (per engine and class) and is reported only when the Sentinel plan's sufficiency rule SUFF-1 is met
 * (n >= 30, >= 5 codebase clusters, blind exposure, interval width <= 0.30). Until then the cell says NOT MEASURED and names what
 * is missing. No global confidence score exists anywhere in this module.
 */
export const ENGINE_PROFILE_VERSION = "brain-engine-profiles/1";
export const ROUTER_VERSION = "brain-engine-router/1";

type Role = "produce" | "challenge" | "reproduce" | "measure" | "question";
interface EngineDef { id: string; component: string; capability: string | null; role: Role; step: string; family: string | null; generators: string[]; evaluator: RegExp | null; unattended: boolean }

/** The engines the Brain coordinates. `family` is the analysis substrate (analysis-identity.ts): agreement inside one family is not independent. */
export const ENGINES: readonly EngineDef[] = [
  { id: "structural", component: "structural", capability: "solidity-structural-specialists", role: "produce", step: "analyze_structure", family: PARSER_FAMILY, generators: ["solidity-structural-specialists"], evaluator: null, unattended: true },
  { id: "slither", component: "slither", capability: "slither", role: "produce", step: "slither_scan", family: "slither-ir", generators: ["slither"], evaluator: null, unattended: true },
  { id: "challenge", component: "challenge", capability: "agentsmith-execution-validators", role: "challenge", step: "challenge_leads", family: PARSER_FAMILY, generators: [], evaluator: /^(execution-challenge-|reentrancy-execution-validator$)/, unattended: true },
  { id: "foundry", component: "foundry", capability: "foundry-forge", role: "reproduce", step: "foundry_validate", family: "evm-execution", generators: [], evaluator: /^foundry-forge$/, unattended: true },
  { id: "apex", component: "apex", capability: null, role: "measure", step: "apex_shadow", family: null, generators: [], evaluator: null, unattended: true },
  { id: "weirdness", component: "weirdness", capability: null, role: "question", step: "weirdness_questions", family: PARSER_FAMILY, generators: ["weirdness-rules"], evaluator: null, unattended: false },
  { id: "claude", component: "claude", capability: null, role: "produce", step: "specialist_review", family: "claude-model", generators: ["claude-scoping", "claude-accounting", "claude-path", "claude-assumptions", "claude-liveness", "claude-hunter"], evaluator: null, unattended: false },
];

/** The bug class of a stored lead family (`solidity-<class>`, `slither-<detector>`); null when the family maps to no tracked class. */
export function classOfFamily(family: string): string | null {
  if (family.startsWith("solidity-")) return family.slice("solidity-".length);
  if (family.startsWith("slither-")) return SLITHER_DETECTOR_CLASS[family.slice("slither-".length)] ?? null;
  return null;
}

export interface ClassCell {
  class: string; declared: boolean;
  /** development baseline, producers: documented bugs of this class, how many this engine flagged, which it missed, and its leads in the class */
  development: Record<string, unknown> | null;
  /** owner verdicts stored in this database on this engine's leads of this class */
  adjudicated: { confirmed: number; false_positive: number; other: number; n: number };
  reliability: "NOT MEASURED" | { confirmed_of_adjudicated: number; n: number };
  reliability_missing: string[];
}
export interface EngineProfile {
  id: string; name: string; role: Role; version: string | null; analysis_family: string | null; shares_family_with: string[];
  integration: string; status: string;
  declared: { classes: string[]; inputs: string[]; outputs: string[]; limitations: string[]; failure_modes: string[]; runtime: string | null; cost_units: number | null; cost_note: string | null; requires: string[] };
  available_here: { available: boolean; reason: string };
  measured: Array<{ metric: string; set: string; set_kind: string; numerator: number; denominator: number; exposure: string; basis: string; engine_version: string; source: string }>;
  development: Record<string, unknown> | null;
  production: { steps: Array<{ status: string; n: number }>; median_seconds: number | null; leads: number; evaluations: { supports: number; weakens: number; abstained: number }; adjudicated: number } | null;
  by_class: ClassCell[];
  weaknesses: Array<{ weakness: string; basis: "declared" | "development" | "production" }>;
}

type Row = Record<string, any>;
const capabilityOf = (id: string | null): Capability | null => (id ? CAPABILITIES.find((c) => c.id === id) ?? null : null);
const componentOf = (id: string): ComponentDef => { const c = COMPONENTS.find((x) => x.id === id); if (!c) throw new Error(`brain engines: unknown component ${id}`); return c; };

interface ProductionFacts { steps: Row[]; leads: Row[]; evals: Row[]; verdicts: Row[] }
async function productionFacts(pool: Pool): Promise<ProductionFacts> {
  const q = async (sql: string) => (await pool.query<Row>(sql)).rows;
  return {
    steps: await q(`SELECT step_key, status, count(*)::int AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM completed_at - started_at)) FILTER (WHERE status = 'succeeded' AND started_at IS NOT NULL AND completed_at IS NOT NULL) AS median_s FROM workflow_steps GROUP BY 1, 2`),
    leads: await q("SELECT generator_id, family, count(*)::int AS n FROM hypotheses GROUP BY 1, 2"),
    evals: await q("SELECT evaluator_id, outcome, count(*)::int AS n FROM hypothesis_evaluations GROUP BY 1, 2"),
    // the owner's LATEST disclosed adjudication per lead; a lead with none is not here
    verdicts: await q(`SELECT generator_id, family, verdict, count(*)::int AS n FROM (SELECT DISTINCT ON (r.hypothesis_id) h.generator_id, h.family, r.verdict FROM hypothesis_reviews r JOIN hypotheses h ON h.id = r.hypothesis_id
      WHERE r.review_mode = 'disclosed_adjudication' AND r.reviewer_kind = 'human' ORDER BY r.hypothesis_id, r.created_at DESC, r.id DESC) x GROUP BY 1, 2, 3`),
  };
}

/** Every engine's profile. Without a pool (or with one that fails) `production` is null: nothing is assumed about stored history. */
export async function engineProfiles(pool: Pool | null, env: Record<string, string | undefined> = process.env): Promise<EngineProfile[]> {
  const facts = pool ? await productionFacts(pool) : null;
  const avail = availability(env);
  const keyClass = new Map(DEV_BASELINE_KEY.map((k) => [k.id, k.class]));
  return ENGINES.map((e) => {
    const comp = componentOf(e.component); const cap = capabilityOf(e.capability);
    const a = cap ? avail.find((x) => x.capability.id === cap.id) : undefined;
    const dev: Row | null = e.role === "produce" ? ((DEV_BASELINE.producers as Row)[e.id] ?? null) : ((DEV_BASELINE.executors as Row)[e.id] ?? null);
    const declaredClasses = cap ? [...cap.classes] : [];

    const myLeads = facts ? facts.leads.filter((r) => e.generators.includes(String(r.generator_id))) : [];
    const myEvals = facts && e.evaluator ? facts.evals.filter((r) => e.evaluator!.test(String(r.evaluator_id))) : [];
    const myVerdicts = facts ? facts.verdicts.filter((r) => e.generators.includes(String(r.generator_id))) : [];
    const mySteps = facts ? facts.steps.filter((r) => comp.stepKeys.includes(String(r.step_key)) || r.step_key === e.step) : [];
    const sum = (rows: Row[], f: (r: Row) => boolean = () => true) => rows.filter(f).reduce((n, r) => n + Number(r.n), 0);

    const classes = [...new Set([...declaredClasses, ...((dev?.by_class as Row[] | undefined) ?? []).map((c) => String(c.class)), ...myVerdicts.map((r) => classOfFamily(String(r.family))).filter((c): c is string => c !== null)])].sort();
    const by_class: ClassCell[] = classes.map((cls) => {
      const d = ((dev?.by_class as Row[] | undefined) ?? []).find((c) => c.class === cls) ?? null;
      let development: Record<string, unknown> | null = d ? { ...d } : null;
      if (e.role === "produce" && dev) {
        const items = (dev.key as Row[]).filter((k) => keyClass.get(String(k.id)) === cls);
        development = { leads: d ? Number(d.leads) : 0, documented_bugs: items.length, flagged: items.filter((k) => k.strict).length, missed: items.filter((k) => !k.strict).map((k) => String(k.id)), exposure: e.id === "structural" ? "tuned" : "seen" };
      }
      const v = myVerdicts.filter((r) => classOfFamily(String(r.family)) === cls);
      const confirmed = sum(v, (r) => r.verdict === "supports"), fp = sum(v, (r) => r.verdict === "rejects"), n = sum(v);
      // only confirmed and false-positive verdicts are outcomes a rate can be made of; unresolved or insufficient ones are neither
      const decided = confirmed + fp;
      const s = suff1({ numerator: confirmed, denominator: decided, clusters: null, exposure: "not_recorded" });
      return { class: cls, declared: declaredClasses.includes(cls), development, adjudicated: { confirmed, false_positive: fp, other: n - decided, n },
        reliability: s.sufficient ? { confirmed_of_adjudicated: confirmed / decided, n: decided } : "NOT MEASURED",
        reliability_missing: s.sufficient ? [] : decided === 0 ? ["no adjudicated outcome in this class"] : s.missing };
    });

    const weaknesses: EngineProfile["weaknesses"] = [...(cap?.profile.limitations ?? []).map((w) => ({ weakness: w, basis: "declared" as const }))];
    if (dev && e.role === "produce") {
      const missed = (dev.missed as string[]).map((id) => `${id} (${keyClass.get(id) ?? "?"})`);
      if (missed.length) weaknesses.push({ weakness: `development baseline: missed ${missed.length} of ${DEV_BASELINE.key_items} documented bugs: ${missed.join(", ")}`, basis: "development" });
      if ((dev.only_this_producer as string[]).length === 0) weaknesses.push({ weakness: "development baseline: flagged no documented bug that another producer did not also flag", basis: "development" });
      weaknesses.push({ weakness: `development baseline: ${dev.leads_on_no_key_item} of ${dev.leads} leads sit on no documented bug and were never adjudicated (precision NOT MEASURED)`, basis: "development" });
    }
    if (dev && e.role !== "produce" && Number(dev.attempts) > 0) {
      weaknesses.push({ weakness: `development baseline: abstained on ${dev.abstained} of ${dev.attempts} attempts (${(dev.abstained_by_cause as Row[]).map((c) => `${c.count} ${String(c.cause).replace(/_/g, " ")}`).join(", ")})`, basis: "development" });
      const unsupported = (dev.key_items_attempted as string[]).filter((id) => !(dev.key_items_supported as string[]).includes(id));
      if (unsupported.length) weaknesses.push({ weakness: `development baseline: gave no supporting result on ${unsupported.length} of ${(dev.key_items_attempted as string[]).length} documented bugs it attempted (${unsupported.join(", ")})`, basis: "development" });
    }
    const failed = sum(mySteps, (r) => r.status === "failed");
    if (failed > 0) weaknesses.push({ weakness: `production: ${failed} failed step${failed === 1 ? "" : "s"} recorded`, basis: "production" });

    const median = mySteps.find((r) => r.status === "succeeded" && r.median_s !== null);
    return {
      id: e.id, name: comp.name, role: e.role, version: cap ? cap.version : comp.currentVersion ?? null, analysis_family: e.family,
      shares_family_with: e.family ? ENGINES.filter((o) => o.id !== e.id && o.family === e.family).map((o) => o.id) : [],
      integration: comp.integration, status: comp.status,
      declared: { classes: declaredClasses, inputs: cap?.profile.inputs ?? [], outputs: cap?.profile.outputs ?? [], limitations: cap?.profile.limitations ?? [], failure_modes: cap?.profile.failureModes ?? [],
        runtime: cap?.profile.runtime ?? null, cost_units: cap?.profile.costUnits ?? null, cost_note: cap?.profile.costNote ?? null, requires: (cap?.requires ?? []).map((r) => r.what) },
      available_here: a ? { available: a.available, reason: a.reason } : { available: false, reason: comp.integration === "restricted_target" ? "runs only for one approved target" : `no assignable capability: ${comp.integration.replace(/_/g, " ")}` },
      measured: REGISTRY.measurements.filter((m) => m.component === e.component).map((m) => ({ metric: m.metric, set: m.set.id, set_kind: m.set.kind, numerator: m.numerator, denominator: m.denominator, exposure: m.exposure, basis: m.basis, engine_version: m.engine_version, source: m.source.path })),
      development: dev ? { rules: DEV_BASELINE.rules, repository: DEV_BASELINE.repository, label: DEV_BASELINE.label, ...Object.fromEntries(Object.entries(dev).filter(([k]) => k !== "by_class" && k !== "key")) } : null,
      production: facts ? { steps: [...new Map(mySteps.map((r) => [String(r.status), 0])).keys()].sort().map((st) => ({ status: st, n: sum(mySteps, (r) => r.status === st) })), median_seconds: median ? Math.round(Number(median.median_s) * 10) / 10 : null,
        leads: sum(myLeads), evaluations: { supports: sum(myEvals, (r) => r.outcome === "supports"), weakens: sum(myEvals, (r) => r.outcome === "weakens" || r.outcome === "contradicts"), abstained: sum(myEvals, (r) => r.outcome === "inconclusive") }, adjudicated: sum(myVerdicts) } : null,
      by_class, weaknesses,
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Routing: which engines for this investigation, in what order, and why not the others. A fixed rule set; nothing learned.

export interface RouteInput {
  /** whether the pinned commit holds Solidity production source (the autopilot's inventory) */
  solidityProductionSource: boolean;
  /** the stages the approval covers: the router never selects a stage outside them (it cannot widen its own authority) */
  approvedStages: readonly string[];
  /** an unattended run (the autopilot) or an operator-driven one */
  unattended: boolean;
}
export interface RouteChoice { engine: string; step: string; role: Role; order: number | null; selected: boolean; rule: string; reason: string }

const ROLE_ORDER: Role[] = ["produce", "question", "challenge", "reproduce", "measure"];

/**
 * brain-engine-router/1. Rules, first match decides a skip:
 *   R1 no Solidity production source: nothing runs.
 *   R2 the engine has no unattended role and the run is unattended: skipped.
 *   R3 the engine is not available on this machine (tools not installed or not verified): skipped.
 *   R4 the engine's stage is not in the approved stage set: skipped (the router cannot add a stage).
 *   R5 reproduction is never allocated up front: it is decided per lead after challenge (brain-reproduction-rule/1).
 *   R6 otherwise selected. Producers run cheapest first; a second producer is justified by a different analysis family, not by its alerts.
 */
export function routeEngines(input: RouteInput, profiles: EngineProfile[]): RouteChoice[] {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const selectedProducers: EngineProfile[] = [];
  const out: RouteChoice[] = [];
  const ordered = [...ENGINES].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || (byId.get(a.id)?.declared.cost_units ?? 99) - (byId.get(b.id)?.declared.cost_units ?? 99));
  let order = 0;
  for (const e of ordered) {
    const p = byId.get(e.id); if (!p) continue;
    const skip = (rule: string, reason: string) => out.push({ engine: e.id, step: e.step, role: e.role, order: null, selected: false, rule, reason });
    if (!input.solidityProductionSource) { skip("R1", "the commit holds no Solidity production source"); continue; }
    if (input.unattended && !e.unattended) { skip("R2", `no unattended role: ${p.integration.replace(/_/g, " ")}`); continue; }
    if (!p.available_here.available) { skip("R3", `not available here: ${p.available_here.reason}`); continue; }
    if (!input.approvedStages.includes(e.step)) { skip("R4", "its stage is not in this run's approved stage set"); continue; }
    if (e.role === "reproduce") { skip("R5", "decided per lead after challenge by brain-reproduction-rule/1, never allocated up front"); continue; }
    let reason: string;
    if (e.role === "produce") {
      const otherFamily = selectedProducers.every((s) => s.analysis_family !== p.analysis_family);
      const dev = p.development as Row | null;
      reason = selectedProducers.length === 0 ? `first producer: lowest cost (${p.declared.cost_note ?? "cost not declared"})`
        : otherFamily ? `second producer from a different analysis family (${p.analysis_family}): where it agrees with ${selectedProducers.map((s) => s.id).join(", ")} the agreement is cross-family${dev ? `; development baseline: ${(dev.only_this_producer as string[]).length} documented bug(s) only it flagged` : ""}`
        : `additional producer of the same analysis family as ${selectedProducers.map((s) => s.id).join(", ")}: its agreement adds no independence`;
      selectedProducers.push(p);
    } else if (e.role === "challenge") {
      const same = selectedProducers.filter((s) => s.analysis_family === p.analysis_family).map((s) => s.id), cross = selectedProducers.filter((s) => s.analysis_family !== p.analysis_family).map((s) => s.id);
      reason = `challenges every stored lead of its classes${same.length ? `; same analysis family as ${same.join(", ")}, so its support of those leads is corroboration, not independent confirmation` : ""}${cross.length ? `; cross-family for ${cross.join(", ")} leads` : ""}`;
    } else reason = e.role === "measure" ? "measurement only: its output is never evidence" : "raises questions for a person, never claims";
    out.push({ engine: e.id, step: e.step, role: e.role, order: ++order, selected: true, rule: "R6", reason });
  }
  return out;
}

/** For one lead: which evaluators could check it, and whether each would be independent of the engine that raised it. */
export function leadChecks(lead: { generatorKind: string; generatorId: string; family: string }, profiles: EngineProfile[]): Array<{ engine: string; covers_class: boolean; relation: EvaluationRelation | "not_an_evaluator"; available_here: boolean; note: string }> {
  const cls = classOfFamily(lead.family);
  return profiles.filter((p) => p.role === "challenge" || p.role === "reproduce").map((p) => {
    const evaluatorId = p.id === "foundry" ? "foundry-forge" : cls ? (cls === "reentrancy" ? "reentrancy-execution-validator" : `execution-challenge-${cls}`) : "";
    const known = analysisIdentity(evaluatorId);
    const relation = known ? evaluationRelation({ kind: lead.generatorKind, id: lead.generatorId }, evaluatorId) : "not_an_evaluator";
    const covers = cls !== null && p.declared.classes.includes(cls) && relation !== "not_an_evaluator";
    return { engine: p.id, covers_class: covers, relation, available_here: p.available_here.available,
      note: !covers ? `does not cover ${cls ?? "this lead's class"}` : relation === "cross-family" ? "independent of the engine that raised the lead" : relation === "same-family" ? "same analysis family as the engine that raised the lead: corroboration only" : "family unknown: never counted as independent" };
  });
}

/**
 * Cross-engine comparison over the stored leads of one run or of everything: per function, which producers flagged it. Agreement inside
 * one analysis family is listed apart from cross-family agreement, and neither is called confirmation.
 */
export async function crossEngine(pool: Pool, runId?: string): Promise<{ functions_with_leads: number; by_one_engine: Array<{ engine: string; functions: number }>; cross_family_agreement: number; same_family_only_agreement: number; note: string }> {
  // lead keys are recorded by the producing step (structural analysis and Slither alike): file, contract and function name
  const rows = (await pool.query<Row>(`SELECT s.workflow_run_id, h.generator_id, k->'facts'->>'file' AS file, k->'anchor'->>'contract' AS contract, split_part(k->'anchor'->>'function', '(', 1) AS fn
      FROM workflow_steps s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.output->'lead_keys') = 'array' THEN s.output->'lead_keys' ELSE '[]'::jsonb END) k
      JOIN hypotheses h ON h.id::text = k->>'hypothesis_id' AND h.workflow_run_id = s.workflow_run_id
     WHERE s.step_key IN ('analyze_structure', 'slither_scan') AND s.status = 'succeeded' AND k->'facts'->>'file' IS NOT NULL AND k->'anchor'->>'function' IS NOT NULL ${runId ? "AND s.workflow_run_id = $1" : ""}`, runId ? [runId] : [])).rows;
  const groups = new Map<string, Set<string>>();
  for (const r of rows) { const k = [r.workflow_run_id, r.file, r.contract, r.fn].join("\u0000"); const e = ENGINES.find((x) => x.generators.includes(String(r.generator_id)))?.id ?? `unlisted:${r.generator_id}`; (groups.get(k) ?? groups.set(k, new Set()).get(k)!).add(e); }
  const single = new Map<string, number>(); let cross = 0, same = 0;
  for (const engines of groups.values()) {
    if (engines.size === 1) { const e = [...engines][0]!; single.set(e, (single.get(e) ?? 0) + 1); continue; }
    const families = new Set([...engines].map((e) => ENGINES.find((x) => x.id === e)?.family ?? `unknown:${e}`));
    if (families.size > 1) cross++; else same++;
  }
  return { functions_with_leads: groups.size, by_one_engine: [...single.entries()].sort((a, b) => b[1] - a[1]).map(([engine, functions]) => ({ engine, functions })), cross_family_agreement: cross, same_family_only_agreement: same,
    note: "grouped by the file, contract and function each producing step recorded for its leads; agreement is not confirmation, and an engine flagging alone is not a false positive: neither is adjudicated here" };
}
