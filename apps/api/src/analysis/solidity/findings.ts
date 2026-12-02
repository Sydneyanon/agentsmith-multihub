/**
 * Step 4, workstream B: the INTEGRATED investigation record, built only from stored records.
 *
 * It consolidates what already exists rather than duplicating it: the C2 investigation (one per lead identity, lead-identity.ts, key
 * scheme agentsmith-lead-key/2) is the unit. To each investigation this adds, mechanically and with the rule that produced it:
 *   - every contributing engine and analysis family (generators, evaluators, the template reproducer, cross-checks), with APEX labelled
 *     measurement-only (its would-be hypotheses are never stored, so it never contributes to a record) and Weirdness experimental;
 *   - every hypothesis, every latest evaluation (evaluator, family, relation to the generator and to the whole investigation), every
 *     reproduction record (template, oracle, controls, both raw outputs by hash, the harness by hash, re-checked here);
 *   - cross-engine LINKS: the same lead from two generators, related or possibly-same leads (identity relationships), and which engine
 *     corroborated, weakened or left inconclusive another engine's lead, each with its independence (same-family is corroboration only);
 *   - the CHALLENGES each hypothesis received from the engines that exist today, and those that could not apply, with the reason;
 *   - a FINDING TIER (hypothesis / inconclusive / weakened / supported / reproduced) by the exact rules in TIER_RULES;
 *   - TRACEABILITY: source file + line anchors with blob and excerpt hashes, evidence records with their input hashes, tool versions and
 *     manifests, and the reproducible test (harness blob and raw output hashes) when one exists.
 * Nothing here writes, upgrades a status in the database, or calls a tool. This module never produces `contradicts` (P1 is not approved).
 * Owner decision A (2026-11-29): a legacy `contradicts` (written by the existing parser-family reentrancy validator) is PRESERVED as
 * stored, never rewritten, and MAPPED to the canonical tier `weakened` at read time; the raw word stays visible in the reason and links.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { analysisIdentity, PARSER_FAMILY, type EvaluationRelation } from "../../analysis-identity.js";
import { normaliseFunction, type Investigation } from "./lead-identity.js";

export const FINDING_TIER_RULE = "agentsmith-finding-tier/1";
export type FindingTier = "reproduced" | "supported" | "inconclusive" | "weakened" | "hypothesis";
export const TIER_ORDER: readonly FindingTier[] = ["reproduced", "supported", "inconclusive", "weakened", "hypothesis"];
/**
 * The preregistered EVIDENCE templates of stage-4 template reproduction (engine/reproduction/registry.ts, useAs "evidence"), and the
 * lead classes they apply to. Mirrored here because the reproduction module is excluded from the production build; a unit test keeps
 * them equal to the registry. T-OVF-WRAP@1 is measurement-only and can never make a lead reproduced.
 */
export const EVIDENCE_TEMPLATES: Readonly<Record<string, readonly string[]>> = { "T-AC-ROLE@1": ["access-control"], "T-UC-SEND@1": ["unchecked-call"] };
export const TEMPLATE_CLASSES = new Set(Object.values(EVIDENCE_TEMPLATES).flat());
const REPRODUCER = "foundry-forge";

/** The exact rule of each tier, applied in this order (the first that holds wins). Recorded with every tier. */
export const TIER_RULES: Readonly<Record<FindingTier, string>> = {
  weakened: "W: at least one LATEST evaluation (per hypothesis and evaluator, any evaluator of any family; measurement-only shadow output is excluded before anything is computed) is `weakens` or `contradicts` (`contradicts` is written today only by the existing parser-family reentrancy validator when its bounded execution runs a counterexample; no new `contradicts` is introduced, and there is no tier beyond weakened for it). A weakening is never outweighed: it takes precedence over every support and every reproduction, which are then listed as a disagreement.",
  reproduced: "R: not W, and at least one member hypothesis has a template-reproduction record that passes ALL of: (1) its latest foundry-forge evaluation is `supports` (written only by the preregistered derivation, derive.ts: two identical pinned runs, every observation pair well formed, every control passed, verified tools); (2) the stored step result for it says outcome `supports`, code `oracle_fired`; (3) its template is a preregistered EVIDENCE template (T-AC-ROLE@1, T-UC-SEND@1; T-OVF-WRAP@1 is measurement-only); (4) the stored tool record is verified, has TWO runs whose per-test pass/fail results are identical, and both raw outputs are hashed; (5) the harness blob is stored and re-hashes to its recorded sha256; (6) the evaluator's family (evm-execution) differs from EVERY generator family of the investigation.",
  supported: "S: not W, not R, and at least one latest non-abstaining evaluation is `supports` and is CROSS-FAMILY to the WHOLE investigation: the evaluator's analysis family differs from every contributing generator's family, and every generator's family is known. A support from the generator's own family (e.g. the parser-family execution validators on a structural lead) or from an unknown family never makes a lead supported; it is listed as corroboration only.",
  inconclusive: "I: not W, R or S, and at least one latest NON-abstaining evaluation exists (it is `inconclusive`, or a same-family / unknown-family `supports`, shown as corroboration only).",
  hypothesis: "H: none of the above: no latest evaluation exists other than recorded abstentions (`no-independent-validator`). The lead is claimed and nothing has evaluated it.",
};

export type TierEvaluation = { evaluation_id: string; hypothesis_id: string; evaluator_id: string; evaluator: string; analysis_family: string | null; outcome: string; relation: EvaluationRelation; relation_to_investigation: EvaluationRelation };
export type ReproductionRecord = {
  hypothesis_id: string; evaluation_id: string | null; step_id: string | null; template: string | null; oracle: string | null; controls: string[]; outcome: string; code: string | null; effect_tier: string | null;
  observations: Record<string, boolean | null> | null; abstained: boolean; reason: string | null;
  harness: Array<{ path: string; blob_sha256: string; stored: boolean; rehash_ok: boolean }>; match_test: string | null;
  tool: { name: string; version: string | null; verified: boolean; manifest_sha256: string | null; runs: number; identical_runs: boolean; raw_output_sha256: string[]; raw_output_blobs: string[]; exit_codes: number[] } | null;
  target_compile: { solc: string | null; solc_sha256: string | null; source_sha256: string | null; bytecode_sha256: string | null } | null;
  /** the R rule's checks for THIS record, each named; `passes` only when every one holds */
  check: { passes: boolean; failed: string[] };
};
export type TierDecision = { tier: FindingTier; rule: typeof FINDING_TIER_RULE; clause: string; reason: string; basis_evaluation_ids: string[]; corroboration_only: string[]; disagreement: boolean };

const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const evaluatorIdOf = (evaluator: string) => evaluator.split("@")[0]!;

/** R (1)-(6) for one stored reproduction record; `relation` is the evaluator's relation to the investigation (or to the hypothesis for a per-hypothesis tier). */
export function reproductionCheck(r: Omit<ReproductionRecord, "check">, latestReproducerOutcome: string | null, relation: EvaluationRelation): { passes: boolean; failed: string[] } {
  const failed: string[] = [];
  if (latestReproducerOutcome !== "supports") failed.push("(1) the latest foundry-forge evaluation is not supports");
  if (r.outcome !== "supports" || r.code !== "oracle_fired") failed.push(`(2) the stored result is ${r.outcome}/${r.code ?? "no code"}, not supports/oracle_fired`);
  if (!r.template || !EVIDENCE_TEMPLATES[r.template]) failed.push(`(3) ${r.template ?? "no template"} is not a preregistered evidence template`);
  if (!r.tool || !r.tool.verified) failed.push("(4) the tools were not verified");
  else if (r.tool.runs !== 2 || !r.tool.identical_runs || r.tool.raw_output_sha256.length !== 2) failed.push("(4) two identical runs with both raw outputs hashed are not recorded");
  if (!r.harness.length || !r.harness.every((x) => x.stored && x.rehash_ok)) failed.push("(5) the harness blob is missing or does not re-hash to its recorded sha256");
  if (relation !== "cross-family") failed.push(`(6) the reproducer is ${relation} to the generators`);
  return { passes: failed.length === 0, failed };
}

/** The tier of a set of latest evaluations and reproduction records, by TIER_RULES. `key` picks the relation used for independence. */
export function decideTier(evals: readonly TierEvaluation[], repros: readonly ReproductionRecord[], key: "relation" | "relation_to_investigation"): TierDecision {
  const real = evals.filter((e) => e.relation !== "abstention");
  const base = { rule: FINDING_TIER_RULE } as const;
  const supportsCross = real.filter((e) => e.outcome === "supports" && e[key] === "cross-family");
  const corroborationOnly = real.filter((e) => e.outcome === "supports" && e[key] !== "cross-family").map((e) => e.evaluation_id);
  const weakening = real.filter((e) => e.outcome === "weakens" || e.outcome === "contradicts");
  const passing = repros.filter((r) => r.check.passes);
  if (weakening.length) return { ...base, tier: "weakened", clause: "W", basis_evaluation_ids: weakening.map((e) => e.evaluation_id), corroboration_only: corroborationOnly, disagreement: supportsCross.length + passing.length > 0,
    reason: `${weakening.map((e) => `${e.evaluator} (${e.analysis_family ?? "family not recorded"}) ${e.outcome}`).join("; ")}${supportsCross.length + passing.length ? `; DISAGREEMENT kept: ${[...supportsCross.map((e) => `${e.evaluator} supports`), ...passing.map(() => "a template reproduction passed")].join("; ")}` : ""}` };
  if (passing.length) return { ...base, tier: "reproduced", clause: "R", basis_evaluation_ids: passing.map((r) => r.evaluation_id!).filter(Boolean), corroboration_only: corroborationOnly, disagreement: false,
    reason: passing.map((r) => `${r.template} (${r.oracle}) fired in two identical verified runs, effect tier ${r.effect_tier}; controls ${r.controls.join(", ")} passed`).join("; ") };
  if (supportsCross.length) return { ...base, tier: "supported", clause: "S", basis_evaluation_ids: supportsCross.map((e) => e.evaluation_id), corroboration_only: corroborationOnly, disagreement: false,
    reason: supportsCross.map((e) => `${e.evaluator} (${e.analysis_family}) supports, cross-family`).join("; ") };
  if (real.length) return { ...base, tier: "inconclusive", clause: "I", basis_evaluation_ids: real.map((e) => e.evaluation_id), corroboration_only: corroborationOnly, disagreement: false,
    reason: corroborationOnly.length ? `${corroborationOnly.length} support(s) from a generator's own or an unknown family (corroboration only); no independent support` : "every evaluation was inconclusive" };
  return { ...base, tier: "hypothesis", clause: "H", basis_evaluation_ids: [], corroboration_only: [], disagreement: false, reason: evals.length ? "only recorded abstentions: no evaluator examines this class" : "no evaluation recorded" };
}

// ------------------------------------------------------------------------------------------------------------ the record
export type EngineRole = "generator" | "evaluator" | "reproducer" | "cross_check";
export type CrossEngineLink = {
  kind: "same_lead_key" | "related_lead" | "possibly_same_lead" | "evaluation" | "detection_cross_check";
  from: { engine: string; family: string | null; hypothesis_id: string | null };
  to: { engine: string; family: string | null; hypothesis_id: string | null; investigation_id: string | null };
  independence: "cross-family" | "same-family" | "unknown-family";
  /** what the link says, in one word: generation agreement, corroborated, weakened, left_inconclusive, detected_related, no_detection, not_checked */
  effect: string; note: string;
};
export type Challenge = {
  hypothesis_id: string; challenger: string; challenger_family: string; kind: "evaluation" | "cross_check";
  independence: "cross-family" | "same-family" | "unknown-family";
  status: "applied" | "abstained" | "not_applicable" | "not_run";
  outcome: string | null; evaluation_id: string | null; counts_for_tier: boolean; reason: string;
};
export type InvestigationRecord = {
  investigation_id: string; lead_key: string; key_scheme: string; class: string | null; anchor: Investigation["anchor"];
  /** what the record is about, independent of the run and the repository name: the anchor (class, contract, function), the mechanism and every generator's claim */
  keyed_by_content: string;
  tier: FindingTier; tier_decision: TierDecision;
  hypotheses: Array<{ hypothesis_id: string; generator: string; analysis_family: string | null; produced_by_step: string | null; claim: string; tier: FindingTier; tier_decision: TierDecision }>;
  engines: Array<{ engine: string; family: string | null; roles: EngineRole[]; label: string | null }>;
  independence: { generator_families: string[]; independent_generation: boolean; cross_family_supports: number; same_family_supports: number; unknown_family_supports: number; note: string };
  evaluations: TierEvaluation[];
  reproductions: ReproductionRecord[];
  links: CrossEngineLink[];
  challenges: Challenge[];
  traceability: {
    snapshot: { id: string; repository: string; commit_sha: string; manifest_sha256: string };
    anchors: Array<{ hypothesis_id: string; path: string; line_start: number; line_end: number; role: string; span_id: string; blob_sha256: string; excerpt_sha256: string }>;
    evidence_records: Array<{ evaluation_id: string; evaluator: string; outcome: string; input_sha256: string; cited_span_ids: string[]; step_key: string | null }>;
    tools: Array<{ engine: string; name: string; version: string | null; verified: boolean | null; manifest_sha256: string | null; detail: Record<string, unknown> }>;
    reproducible_test: { harness: ReproductionRecord["harness"]; raw_output_sha256: string[]; match_test: string | null; template: string | null; evaluation_id: string | null } | null;
  };
  record_sha256: string;
};
export type FindingSummary = {
  rule: typeof FINDING_TIER_RULE; tier_rules: typeof TIER_RULES; investigations: number; hypotheses: number;
  by_tier: Record<FindingTier, number>; hypotheses_by_tier: Record<FindingTier, number>;
  by_engine: Record<string, { family: string | null; label: string | null; hypotheses: number; investigations: number; by_tier: Record<FindingTier, number>; evaluations: number; evaluations_by_outcome: Record<string, number> }>;
  links_by_kind: Record<string, number>; challenges: { applied: number; abstained: number; not_applicable: number; not_run: number; cross_family_applied: number };
  disagreements: number; measurement_only: { engine: string; note: string }; experimental: string[];
};
export type FindingRecords = { summary: FindingSummary; investigations: InvestigationRecord[] };

type StepRow = { id: string; step_key: string; status: string; output: Record<string, any> | null };
const zeroTiers = (): Record<FindingTier, number> => ({ reproduced: 0, supported: 0, inconclusive: 0, weakened: 0, hypothesis: 0 });
const famRel = (a: string | null, b: string | null): CrossEngineLink["independence"] => (a === null || b === null ? "unknown-family" : a === b ? "same-family" : "cross-family");
const ENGINE_LABEL = (id: string): string | null => (/^apex/i.test(id) ? "measurement only (never evidence)" : /^weirdness/i.test(id) ? "experimental (noisy; v0)" : null);
const effectOf = (outcome: string): string => (outcome === "supports" ? "corroborated" : outcome === "weakens" ? "weakened" : outcome === "contradicts" ? "contradicted" : "left_inconclusive");

/**
 * Builds the integrated record of every investigation of a snapshot. `investigations` are the C2 investigations (passed in by the
 * dossier, which has just computed them). Reads only: step outputs of the run, spans, evaluations and blob hashes.
 */
export async function findingRecords(db: Pick<Pool, "query">, snapshotId: string, investigations: readonly Investigation[]): Promise<FindingRecords> {
  const snap = (await db.query<{ id: string; repository: string; commit_sha: string; manifest_sha256: string; workflow_run_id: string }>("SELECT id, repository, commit_sha, manifest_sha256, workflow_run_id FROM repo_snapshots WHERE id = $1", [snapshotId])).rows[0];
  if (!snap) return { summary: summarise([]), investigations: [] };
  const steps = (await db.query<StepRow>("SELECT id, step_key, status, output FROM workflow_steps WHERE workflow_run_id = $1 AND status = 'succeeded' ORDER BY sequence", [snap.workflow_run_id])).rows;
  const step = (k: string) => steps.find((s) => s.step_key === k) ?? null;
  const hids = investigations.flatMap((i) => i.contributions.map((c) => c.hypothesis_id));
  const spans = (await db.query<{ hypothesis_id: string; role: string; id: string; path: string; line_start: number; line_end: number; blob_sha256: string; excerpt_sha256: string }>(
    `SELECT he.hypothesis_id, he.role, s.id, s.path, s.line_start, s.line_end, s.blob_sha256, s.excerpt_sha256 FROM hypothesis_evidence he JOIN evidence_spans s ON s.id = he.span_id
      WHERE he.hypothesis_id = ANY($1::uuid[]) ORDER BY he.hypothesis_id, (he.role = 'primary') DESC, s.path, s.line_start`, [hids])).rows;
  const evalRows = new Map((await db.query<{ id: string; input_sha256: string; step_key: string | null; spans: string[] | null }>(
    `SELECT e.id, e.input_sha256, st.step_key, array_remove(array_agg(ee.span_id::text ORDER BY ee.span_id), NULL) AS spans FROM hypothesis_evaluations e LEFT JOIN workflow_steps st ON st.id = e.produced_by_step_id
       LEFT JOIN evaluation_evidence ee ON ee.evaluation_id = e.id WHERE e.hypothesis_id = ANY($1::uuid[]) GROUP BY e.id, st.step_key`, [hids])).rows.map((r) => [r.id, r]));

  // the reproduction round (template path: specialist_reproduce by template-reproducer, then foundry_validate), re-checked
  const author = step("specialist_reproduce"); const validate = step("foundry_validate");
  const templateRound = author?.output?.["author"]?.["id"] === "template-reproducer";
  const tests = new Map<string, Record<string, any>>(); for (const t of (templateRound ? author!.output!["tests"] ?? [] : []) as Array<Record<string, any>>) tests.set(String(t["hypothesis_id"]), t);
  const blobShas = [...new Set([...tests.values()].flatMap((t) => ((t["tests"] ?? []) as Array<{ blob_sha256: string }>).map((f) => f.blob_sha256)))];
  const rehash = new Map((await db.query<{ content_sha256: string; actual: string }>("SELECT content_sha256, encode(sha256(content), 'hex') AS actual FROM research_blobs WHERE content_sha256 = ANY($1::text[])", [blobShas])).rows.map((r) => [r.content_sha256, r.actual]));
  const reproBy = new Map<string, Array<Omit<ReproductionRecord, "check">>>();
  if (templateRound && validate) for (const r of (validate.output?.["results"] ?? []) as Array<Record<string, any>>) {
    const hid = String(r["hypothesis_id"]); const t = tests.get(hid) ?? {}; const tool = r["tool"] as Record<string, any> | undefined;
    const runs = Array.isArray(tool?.["results"]) ? (tool!["results"] as Array<Array<{ test: string; passed: boolean }>>) : [];
    const norm = (run: Array<{ test: string; passed: boolean }>) => JSON.stringify([...run].map((x) => [x.test, x.passed]).sort());
    const harness = ((t["tests"] ?? []) as Array<{ path: string; blob_sha256: string }>).map((f) => ({ path: f.path, blob_sha256: f.blob_sha256, stored: rehash.has(f.blob_sha256), rehash_ok: rehash.get(f.blob_sha256) === f.blob_sha256 }));
    const tc = (r["target_compile"] ?? t["target_compile"]) as Record<string, any> | undefined;
    const rec: Omit<ReproductionRecord, "check"> = { hypothesis_id: hid, evaluation_id: (r["evaluation_id"] as string) ?? null, step_id: validate.id, template: (r["template"] as string) ?? (t["template"] as string) ?? null, oracle: (r["oracle"] as string) ?? null,
      controls: (r["controls"] as string[]) ?? [], outcome: String(r["outcome"]), code: (r["code"] as string) ?? null, effect_tier: (r["effect_tier"] as string) ?? null, observations: (r["observations"] as Record<string, boolean | null>) ?? null,
      abstained: r["abstained"] === true || t["none"] === true, reason: t["none"] ? `${String(t["code"])}: ${String(t["reason"] ?? "")}`.slice(0, 600) : null, harness, match_test: (t["match_test"] as string) ?? null,
      tool: tool ? { name: String(tool["name"] ?? "forge"), version: (tool["version"] as string) ?? null, verified: tool["verified"] === true, manifest_sha256: tool["manifest"] ? sha(tool["manifest"]) : null, runs: runs.length,
        identical_runs: runs.length === 2 && norm(runs[0]!) === norm(runs[1]!), raw_output_sha256: (tool["raw_output_sha256"] as string[]) ?? [], raw_output_blobs: (tool["raw_output_blobs"] as string[]) ?? [], exit_codes: (tool["exit_codes"] as number[]) ?? [] } : null,
      target_compile: tc ? { solc: tc["solc"] ?? null, solc_sha256: tc["solc_sha256"] ?? null, source_sha256: tc["source_sha256"] ?? null, bytecode_sha256: tc["bytecode_sha256"] ?? null } : null };
    reproBy.set(hid, [...(reproBy.get(hid) ?? []), rec]);
  }

  // Slither: its mapped leads (by anchor) and its per-file compilation outcome; structural: its leads by anchor
  const slither = step("slither_scan"); const analyze = step("analyze_structure");
  const fnKey = (contract: string, fn: string) => `${contract.replace(/@.*$/, "")}.${normaliseFunction(fn)}`;
  const slitherLeads = new Map<string, Array<{ hypothesisId: string; class: string }>>();
  for (const l of (slither?.output?.["leads"] ?? []) as Array<{ hypothesisId: string; class: string; contract: string; function: string }>) slitherLeads.set(fnKey(l.contract, l.function), [...(slitherLeads.get(fnKey(l.contract, l.function)) ?? []), l]);
  const compiled = new Map<string, { outcome: string; detail: string | null }>(); for (const c of (slither?.output?.["compilations"] ?? []) as Array<{ path: string; outcome: string; detail?: string }>) compiled.set(c.path, { outcome: c.outcome, detail: c.detail ?? null });
  const invOf = new Map<string, string>(); for (const i of investigations) for (const c of i.contributions) invOf.set(c.hypothesis_id, i.investigation_id);
  const byFn = new Map<string, Array<{ hypothesis_id: string; generator: string; family: string | null; cls: string; investigation_id: string }>>();
  for (const i of investigations) if (i.anchor) for (const c of i.contributions) { const k = fnKey(i.anchor.contract, i.anchor.function); byFn.set(k, [...(byFn.get(k) ?? []), { hypothesis_id: c.hypothesis_id, generator: c.generator, family: c.analysis_family, cls: i.anchor.class, investigation_id: i.investigation_id }]); }

  const toolRecords: InvestigationRecord["traceability"]["tools"] = [];
  if (analyze) toolRecords.push({ engine: "structural", name: String(analyze.output?.["specialist"] ?? "solidity-structural-specialists"), version: String(analyze.output?.["analyzer"] ?? "") || null, verified: null, manifest_sha256: null,
    detail: { shared_model_sha256: analyze.output?.["shared_model_sha256"] ?? null, protocol_model_sha256: analyze.output?.["protocol_model_sha256"] ?? null, analyzer_build: analyze.output?.["analyzer_build"] ?? null, derived_by: analyze.output?.["derived_by"] ?? null } });
  const st = slither?.output?.["tool"] as Record<string, any> | undefined;
  if (st) toolRecords.push({ engine: "slither", name: "slither", version: (st["version"] as string) ?? null, verified: st["verified"] === true, manifest_sha256: st["manifest"] ? sha(st["manifest"]) : null,
    detail: { raw_output_sha256: st["raw_output_sha256"] ?? null, input_manifest_sha256: st["input_manifest_sha256"] ?? null, solc_version: st["solc_version"] ?? null, sandbox_network: st["sandbox"]?.["network"] ?? null, detections_total: slither?.output?.["detections_total"] ?? null } });
  const challengeStep = step("challenge_leads");
  if (challengeStep) toolRecords.push({ engine: "execution-validators", name: "challenge_leads", version: String(challengeStep.output?.["analyzer"] ?? "") || null, verified: null, manifest_sha256: null, detail: { derived_by: challengeStep.output?.["derived_by"] ?? null, protocol_model_sha256: challengeStep.output?.["protocol_model"]?.["sha256"] ?? null } });
  if (templateRound && validate) toolRecords.push({ engine: "template-reproduction", name: "template-reproducer + foundry-forge", version: String(validate.output?.["evaluator"]?.["version"] ?? "") || null, verified: null, manifest_sha256: null,
    detail: { registry_sha256: validate.output?.["registry_sha256"] ?? null, preregistration_digest: author?.output?.["author"]?.["preregistration_digest"] ?? null, author: `${String(author?.output?.["author"]?.["id"])}@${String(author?.output?.["author"]?.["version"])}` } });

  const out: InvestigationRecord[] = [];
  for (const inv of investigations) {
    const genFams = new Set(inv.generator_families); const anyUnknownGen = inv.contributions.some((c) => c.analysis_family === null);
    const evals: TierEvaluation[] = inv.contributions.flatMap((c) => c.evaluations.map((e) => ({ evaluation_id: e.evaluation_id, hypothesis_id: c.hypothesis_id, evaluator_id: evaluatorIdOf(e.evaluator), evaluator: e.evaluator, analysis_family: e.analysis_family, outcome: e.outcome, relation: e.relation, relation_to_investigation: e.relation_to_investigation })));
    const latestRepro = (hid: string) => evals.find((e) => e.hypothesis_id === hid && e.evaluator_id === REPRODUCER)?.outcome ?? null;
    const withCheck = (hid: string, key: "relation" | "relation_to_investigation"): ReproductionRecord[] => (reproBy.get(hid) ?? []).map((r) => {
      const ev = evals.find((e) => e.evaluation_id === r.evaluation_id); const rel = ev ? ev[key] : (key === "relation" ? "cross-family" : (genFams.has("evm-execution") ? "same-family" : anyUnknownGen ? "unknown-family" : "cross-family"));
      return { ...r, check: reproductionCheck(r, latestRepro(hid), rel) };
    });
    const repros = inv.contributions.flatMap((c) => withCheck(c.hypothesis_id, "relation_to_investigation"));
    const decision = decideTier(evals, repros, "relation_to_investigation");
    const hyps = inv.contributions.map((c) => { const d = decideTier(evals.filter((e) => e.hypothesis_id === c.hypothesis_id), withCheck(c.hypothesis_id, "relation"), "relation");
      return { hypothesis_id: c.hypothesis_id, generator: c.generator, analysis_family: c.analysis_family, produced_by_step: c.produced_by_step, claim: c.claim, tier: d.tier, tier_decision: d }; });

    // engines and families that contributed, with their role
    const engines = new Map<string, InvestigationRecord["engines"][number]>();
    const addEngine = (engine: string, family: string | null, role: EngineRole) => { const e = engines.get(engine) ?? { engine, family, roles: [], label: ENGINE_LABEL(engine) }; if (!e.roles.includes(role)) e.roles.push(role); engines.set(engine, e); };
    for (const c of inv.contributions) addEngine(c.generator, c.analysis_family, "generator");
    for (const e of evals) addEngine(e.evaluator, e.analysis_family, e.evaluator_id === REPRODUCER && repros.some((r) => r.evaluation_id === e.evaluation_id) ? "reproducer" : "evaluator");

    // cross-engine links
    const links: CrossEngineLink[] = [];
    for (const [i, a] of inv.contributions.entries()) for (const b of inv.contributions.slice(i + 1)) if (a.generator !== b.generator) {
      const rel = famRel(a.analysis_family, b.analysis_family);
      links.push({ kind: "same_lead_key", from: { engine: a.generator, family: a.analysis_family, hypothesis_id: a.hypothesis_id }, to: { engine: b.generator, family: b.analysis_family, hypothesis_id: b.hypothesis_id, investigation_id: inv.investigation_id },
        independence: rel, effect: rel === "cross-family" ? "independent_generation" : "same_family_generation", note: `both generators raised the same lead (same lead key): ${rel === "cross-family" ? "independent GENERATION, not validation" : "same-family co-generation, not independent"}` });
    }
    for (const r of inv.relationships) {
      const other = investigations.find((x) => x.investigation_id === r.with); if (!other) continue;
      for (const a of inv.contributions) for (const b of other.contributions) if (a.generator !== b.generator)
        links.push({ kind: r.relationship === "uncertain" ? "possibly_same_lead" : "related_lead", from: { engine: a.generator, family: a.analysis_family, hypothesis_id: a.hypothesis_id }, to: { engine: b.generator, family: b.analysis_family, hypothesis_id: b.hypothesis_id, investigation_id: other.investigation_id },
          independence: famRel(a.analysis_family, b.analysis_family), effect: r.relationship, note: `${r.rule}: ${r.reason}`.slice(0, 600) });
    }
    for (const c of inv.contributions) for (const e of c.evaluations) if (e.relation !== "abstention")
      links.push({ kind: "evaluation", from: { engine: e.evaluator, family: e.analysis_family, hypothesis_id: null }, to: { engine: c.generator, family: c.analysis_family, hypothesis_id: c.hypothesis_id, investigation_id: inv.investigation_id },
        independence: e.relation === "cross-family" ? "cross-family" : e.relation === "same-family" ? "same-family" : "unknown-family", effect: effectOf(e.outcome),
        note: `${e.evaluator} ${e.outcome} ${c.generator}'s lead${e.relation === "same-family" ? " (same family: corroboration only)" : e.relation === "cross-family" ? " (another family: independent)" : " (family unknown: never counted)"}` });

    // challenges per hypothesis: every engine that exists today, applied or not, with the reason
    const challenges: Challenge[] = [];
    const cls = inv.anchor?.class ?? null;
    for (const c of inv.contributions) {
      const isSlither = c.generator.startsWith("slither@"); const hEvals = evals.filter((e) => e.hypothesis_id === c.hypothesis_id);
      const indep = (fam: string): Challenge["independence"] => famRel(fam, c.analysis_family);
      const validators = hEvals.filter((e) => e.analysis_family === PARSER_FAMILY && analysisIdentity(e.evaluator_id)?.role === "evaluator");
      const abst = hEvals.find((e) => e.relation === "abstention");
      if (validators.length) for (const v of validators) challenges.push({ hypothesis_id: c.hypothesis_id, challenger: v.evaluator, challenger_family: PARSER_FAMILY, kind: "evaluation", independence: indep(PARSER_FAMILY), status: "applied", outcome: v.outcome, evaluation_id: v.evaluation_id, counts_for_tier: indep(PARSER_FAMILY) === "cross-family", reason: indep(PARSER_FAMILY) === "same-family" ? "same family as the generator: corroboration only" : "another family than the generator" });
      else challenges.push({ hypothesis_id: c.hypothesis_id, challenger: "execution validators (challenge_leads)", challenger_family: PARSER_FAMILY, kind: "evaluation", independence: indep(PARSER_FAMILY), status: challengeStep ? "not_applicable" : "not_run", outcome: null, evaluation_id: abst?.evaluation_id ?? null, counts_for_tier: false, reason: challengeStep ? `no execution validator examines class ${cls ?? "?"}${abst ? " (recorded as no-independent-validator)" : ""}` : "the challenge stage did not run" });
      const rep = (reproBy.get(c.hypothesis_id) ?? [])[0]; const repEval = hEvals.find((e) => e.evaluator_id === REPRODUCER);
      if (rep) challenges.push({ hypothesis_id: c.hypothesis_id, challenger: `template reproduction (${rep.template ?? "the template author abstained"})`, challenger_family: "evm-execution", kind: "evaluation", independence: indep("evm-execution"), status: rep.abstained ? "abstained" : "applied", outcome: repEval?.outcome ?? rep.outcome, evaluation_id: rep.evaluation_id, counts_for_tier: indep("evm-execution") === "cross-family" && !rep.abstained, reason: rep.abstained ? `the template author abstained: ${rep.reason ?? ""}` : `${rep.code ?? ""}${rep.effect_tier ? `, effect tier ${rep.effect_tier}` : ""}` });
      else challenges.push({ hypothesis_id: c.hypothesis_id, challenger: "template reproduction", challenger_family: "evm-execution", kind: "evaluation", independence: indep("evm-execution"), status: cls && TEMPLATE_CLASSES.has(cls) ? "not_run" : "not_applicable", outcome: null, evaluation_id: null, counts_for_tier: false,
        reason: cls && TEMPLATE_CLASSES.has(cls) ? (templateRound ? "a template applies to this class, but this hypothesis was not in the run's reproduction round" : "a template applies to this class, but no reproduction round ran on this run") : `no preregistered evidence template for class ${cls ?? "?"} (templates: ${Object.entries(EVIDENCE_TEMPLATES).map(([t, cs]) => `${t} ${cs.join("/")}`).join(", ")})` });
      // cross-checks against the OTHER static producer's records on the same anchor (generation, never an evaluation; never counted)
      const k = inv.anchor ? fnKey(inv.anchor.contract, inv.anchor.function) : null;
      if (!isSlither) {
        const sameInv = inv.contributions.find((x) => x.generator.startsWith("slither@"));
        const onFn = k ? (slitherLeads.get(k) ?? []).filter((l) => invOf.get(l.hypothesisId) !== inv.investigation_id) : [];
        const file = c.evidence.find((e) => e.role === "primary")?.path ?? c.evidence[0]?.path ?? inv.anchor?.file ?? "";
        const comp = compiled.get(file);
        const [status, effect, reason]: [Challenge["status"], string, string] = !slither ? ["not_run", "not_checked", "Slither did not run on this run"]
          : sameInv ? ["applied", "same_issue", "Slither raised the same lead (same lead key): independent generation, not validation"]
          : onFn.length ? ["applied", "detected_related", `Slither raised ${onFn.map((l) => l.class).join(", ")} on the same function (a different lead)`]
          : comp && comp.outcome !== "compiled" ? ["abstained", "not_checked", `Slither abstained on ${file}: ${comp.outcome}${comp.detail ? ` (${comp.detail.slice(0, 160)})` : ""}`]
          : ["applied", "no_detection", "Slither compiled the file and raised no mapped detection on this function (absence of a detection is not evidence against the lead)"];
        challenges.push({ hypothesis_id: c.hypothesis_id, challenger: "slither detections (same anchor)", challenger_family: "slither-ir", kind: "cross_check", independence: indep("slither-ir"), status, outcome: effect, evaluation_id: null, counts_for_tier: false, reason });
        if (slither && !sameInv) links.push({ kind: "detection_cross_check", from: { engine: "slither@0.11.3", family: "slither-ir", hypothesis_id: onFn[0]?.hypothesisId ?? null }, to: { engine: c.generator, family: c.analysis_family, hypothesis_id: c.hypothesis_id, investigation_id: inv.investigation_id }, independence: indep("slither-ir"), effect, note: reason });
      } else {
        const sameInv = inv.contributions.find((x) => !x.generator.startsWith("slither@"));
        const onFn = k ? (byFn.get(k) ?? []).filter((x) => !x.generator.startsWith("slither@") && x.investigation_id !== inv.investigation_id) : [];
        const [status, effect, reason]: [Challenge["status"], string, string] = !analyze ? ["not_run", "not_checked", "structural analysis did not run"]
          : sameInv ? ["applied", "same_issue", "the structural specialists raised the same lead (same lead key): independent generation, not validation"]
          : onFn.length ? ["applied", "detected_related", `the structural specialists raised ${[...new Set(onFn.map((x) => x.cls))].join(", ")} on the same function (a different lead)`]
          : ["applied", "no_detection", "the structural specialists raised no lead on this function (absence is not evidence against the lead)"];
        challenges.push({ hypothesis_id: c.hypothesis_id, challenger: "structural leads (same anchor)", challenger_family: PARSER_FAMILY, kind: "cross_check", independence: indep(PARSER_FAMILY), status, outcome: effect, evaluation_id: null, counts_for_tier: false, reason });
        if (analyze && !sameInv) links.push({ kind: "detection_cross_check", from: { engine: "solidity-structural-specialists@1", family: PARSER_FAMILY, hypothesis_id: onFn[0]?.hypothesis_id ?? null }, to: { engine: c.generator, family: c.analysis_family, hypothesis_id: c.hypothesis_id, investigation_id: inv.investigation_id }, independence: indep(PARSER_FAMILY), effect, note: reason });
      }
      if (slither) addEngine("slither@0.11.3", "slither-ir", isSlither ? "generator" : "cross_check");
      if (analyze && isSlither) addEngine("solidity-structural-specialists@1", PARSER_FAMILY, "cross_check");
    }

    const supports = evals.filter((e) => e.outcome === "supports");
    const anchors = spans.filter((s) => inv.contributions.some((c) => c.hypothesis_id === s.hypothesis_id)).map((s) => ({ hypothesis_id: s.hypothesis_id, path: s.path, line_start: s.line_start, line_end: s.line_end, role: s.role, span_id: s.id, blob_sha256: s.blob_sha256, excerpt_sha256: s.excerpt_sha256 }));
    const bestRepro = repros.find((r) => r.check.passes) ?? repros.find((r) => !r.abstained) ?? null;
    const rec: Omit<InvestigationRecord, "record_sha256"> = {
      investigation_id: inv.investigation_id, lead_key: inv.lead_key, key_scheme: inv.key_scheme, class: cls, keyed_by_content: sha([inv.anchor ? [inv.anchor.class, inv.anchor.contract, inv.anchor.function] : null, inv.identity.mechanism, inv.contributions.map((c) => [c.generator, c.claim]).sort()]), anchor: inv.anchor, tier: decision.tier, tier_decision: decision, hypotheses: hyps,
      engines: [...engines.values()].sort((a, b) => a.engine.localeCompare(b.engine)),
      independence: { generator_families: inv.generator_families, independent_generation: inv.independent_generation, cross_family_supports: supports.filter((e) => e.relation_to_investigation === "cross-family").length,
        same_family_supports: supports.filter((e) => e.relation_to_investigation === "same-family").length, unknown_family_supports: supports.filter((e) => e.relation_to_investigation === "unknown-family").length,
        note: "Relations are to the WHOLE investigation: an evaluator sharing a family with ANY contributing generator is same-family (corroboration, not independent validation); parser-family agreement never counts as independent." },
      evaluations: evals, reproductions: repros, links, challenges,
      traceability: { snapshot: { id: snap.id, repository: snap.repository, commit_sha: snap.commit_sha, manifest_sha256: snap.manifest_sha256 }, anchors,
        evidence_records: evals.map((e) => ({ evaluation_id: e.evaluation_id, evaluator: e.evaluator, outcome: e.outcome, input_sha256: evalRows.get(e.evaluation_id)?.input_sha256 ?? "", cited_span_ids: evalRows.get(e.evaluation_id)?.spans ?? [], step_key: evalRows.get(e.evaluation_id)?.step_key ?? null })),
        tools: toolRecords.filter((t) => { const es = [...engines.values()];
          return t.engine === "structural" ? es.some((e) => e.engine.startsWith("solidity-structural-specialists")) : t.engine === "slither" ? es.some((e) => e.engine.startsWith("slither@"))
            : t.engine === "execution-validators" ? es.some((e) => e.family === PARSER_FAMILY && e.roles.includes("evaluator")) : es.some((e) => e.roles.includes("reproducer") || e.engine.startsWith(`${REPRODUCER}@`)); }),
        reproducible_test: bestRepro ? { harness: bestRepro.harness, raw_output_sha256: bestRepro.tool?.raw_output_sha256 ?? [], match_test: bestRepro.match_test, template: bestRepro.template, evaluation_id: bestRepro.evaluation_id } : null },
    };
    out.push({ ...rec, record_sha256: sha([rec.keyed_by_content, rec.tier, rec.tier_decision.clause, rec.hypotheses.map((h) => [h.generator, h.claim, h.tier]).sort(), rec.evaluations.map((e) => [e.evaluator, e.outcome, e.relation_to_investigation]).sort(), rec.reproductions.map((r) => [r.template, r.outcome, r.code, r.check.passes, r.tool?.raw_output_sha256 ?? []]), anchors.map((a) => [a.path, a.line_start, a.line_end, a.excerpt_sha256])]) });
  }
  out.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || a.investigation_id.localeCompare(b.investigation_id));
  return { summary: summarise(out), investigations: out };
}

function summarise(list: readonly InvestigationRecord[]): FindingSummary {
  const by_tier = zeroTiers(); const hyp = zeroTiers(); const by_engine: FindingSummary["by_engine"] = {}; const links: Record<string, number> = {};
  const ch = { applied: 0, abstained: 0, not_applicable: 0, not_run: 0, cross_family_applied: 0 };
  for (const r of list) {
    by_tier[r.tier] += 1;
    for (const h of r.hypotheses) hyp[h.tier] += 1;
    for (const e of r.engines) {
      const x = by_engine[e.engine] ??= { family: e.family, label: e.label, hypotheses: 0, investigations: 0, by_tier: zeroTiers(), evaluations: 0, evaluations_by_outcome: {} };
      if (e.roles.includes("generator")) { x.investigations += 1; x.by_tier[r.tier] += 1; x.hypotheses += r.hypotheses.filter((h) => h.generator === e.engine).length; }
      for (const ev of r.evaluations.filter((v) => v.evaluator === e.engine)) { x.evaluations += 1; x.evaluations_by_outcome[ev.outcome] = (x.evaluations_by_outcome[ev.outcome] ?? 0) + 1; }
    }
    for (const l of r.links) links[l.kind] = (links[l.kind] ?? 0) + 1;
    for (const c of r.challenges) { ch[c.status] += 1; if (c.status === "applied" && c.independence === "cross-family" && c.kind === "evaluation") ch.cross_family_applied += 1; }
  }
  return { rule: FINDING_TIER_RULE, tier_rules: TIER_RULES, investigations: list.length, hypotheses: list.reduce((n, r) => n + r.hypotheses.length, 0), by_tier, hypotheses_by_tier: hyp, by_engine, links_by_kind: links, challenges: ch,
    disagreements: list.filter((r) => r.tier_decision.disagreement).length,
    measurement_only: { engine: "shadow explorer", note: "Shadow (measurement-only) output is excluded before anything is computed: its would-be hypotheses are never stored, so it contributes to no investigation, link, challenge or tier, and this record is identical with or without it. Its measurements are read from its own step record (GET /v1/research/runs/:id/coordination)." },
    experimental: list.some((r) => r.engines.some((e) => /^weirdness/i.test(e.engine))) ? ["weirdness-rules (Weirdness v0: noisy, experimental; its generator family is not in the code's identity list, so nothing it supports is ever counted)"] : [] };
}

/** A compact markdown section for the dossier: the rules, the counts, and every investigation above `hypothesis` with its basis. */
export function renderFindingsMarkdown(f: FindingRecords): string {
  const o: string[] = ["## Investigations by finding tier\n", `Rule \`${f.summary.rule}\`, applied mechanically to the stored records (first rule that holds wins):\n`, ...(["weakened", "reproduced", "supported", "inconclusive", "hypothesis"] as FindingTier[]).map((t) => `- **${t}**: ${TIER_RULES[t]}`), "",
    `${f.summary.investigations} investigations (${f.summary.hypotheses} hypotheses): ${TIER_ORDER.map((t) => `${t} ${f.summary.by_tier[t]}`).join(", ")}. Per hypothesis: ${TIER_ORDER.map((t) => `${t} ${f.summary.hypotheses_by_tier[t]}`).join(", ")}. ${f.summary.disagreements} investigation(s) carry a recorded disagreement.\n`,
    `Challenges: ${f.summary.challenges.applied} applied (${f.summary.challenges.cross_family_applied} cross-family evaluations), ${f.summary.challenges.abstained} abstained, ${f.summary.challenges.not_applicable} not applicable, ${f.summary.challenges.not_run} not run. Cross-engine links: ${Object.entries(f.summary.links_by_kind).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}.\n`,
    `Measurement only: ${f.summary.measurement_only.note}${f.summary.experimental.length ? ` Experimental: ${f.summary.experimental.join("; ")}.` : ""}\n`];
  for (const r of f.investigations.filter((x) => x.tier !== "hypothesis" && x.tier !== "inconclusive")) {
    o.push(`### ${r.tier.toUpperCase()}: ${r.anchor ? `${r.anchor.contract}.${r.anchor.function} (${r.anchor.class})` : r.lead_key.slice(0, 16)} — rule ${r.tier_decision.clause}`);
    o.push(`${r.tier_decision.reason}. Engines: ${r.engines.map((e) => `${e.engine} [${e.roles.join("/")}${e.family ? `, ${e.family}` : ""}]`).join("; ")}.`);
    o.push(`Anchors: ${r.traceability.anchors.map((a) => `\`${a.path}:${a.line_start}-${a.line_end}\` (excerpt ${a.excerpt_sha256.slice(0, 12)})`).join(", ")}.`);
    if (r.traceability.reproducible_test) o.push(`Reproducible test: ${r.traceability.reproducible_test.template}, harness ${r.traceability.reproducible_test.harness.map((x) => `\`${x.path}\` sha256 ${x.blob_sha256.slice(0, 12)}${x.rehash_ok ? " (re-hashed ok)" : " (NOT verified)"}`).join(", ")}; raw outputs ${r.traceability.reproducible_test.raw_output_sha256.map((s) => s.slice(0, 12)).join(", ")}.`);
    o.push("");
  }
  return o.join("\n");
}
