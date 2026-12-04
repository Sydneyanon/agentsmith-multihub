/**
 * Foundry in the daily cycle (Stage 3B): an INDEPENDENT reproduction engine for other engines' leads.
 *
 * Leads come from three engines' raw output for the same version: Structural findings (class, contract, function), Slither detectors
 * mapped to a class (the function element and its parent contract) and APEX violations (contract, breaking function). A lead is a
 * location and a class, nothing more: the frozen template author never sees the lead's claim, rationale or lines (its input is the anchor,
 * the class and the compiler's ABI and bytecode only; template-author.ts refuses anything else).
 *
 * Each distinct anchor (contract, function, template class) runs once through the unchanged C4 path `runTemplateReproduction`: compile
 * with the pinned solc the pragma selects, author the harness from the FROZEN templates (T-AC-ROLE@1, T-UC-SEND@1, T-OVF-WRAP@1;
 * registry.ts, template-author.ts and derive.ts are not edited), run forge twice offline, derive. The same anchors then run on the fixed
 * twin when the entry stores one, so a reproduction that also "works" on the fixed code is visible.
 *
 * Verdicts, per lead: `supports` / `weakens` / `inconclusive` from the frozen derivation (for T-OVF-WRAP@1, a measurement-only template,
 * `oracle_fired` is reported as a measurement, never as support). An APEX lead runs T-AC-ROLE@1 and is judged by the existing
 * O-PROFIT-NET@1 measurement (derive.ts `apexProfitMeasurement`, evidence: false): APEX's claim is about value, not privilege. Every lead
 * that cannot run says why (no template for its class, the template abstained and its code, a tool failure).
 *
 * The raw record keeps every run whole (compile record, authored test, forge's JSON output of both runs, the derivation), less forge's
 * `duration` fields, which measure this machine: the same inputs give the same bytes.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { apexProfitMeasurement } from "../../apps/api/src/engine/reproduction/derive.js";
import { preregistrationDigest, REGISTRY_SHA256, TEMPLATES } from "../../apps/api/src/engine/reproduction/registry.js";
import type { TemplateRun } from "../../apps/api/src/engine/reproduction/run-template.js";
import { templateFor } from "../../apps/api/src/engine/reproduction/template-author.js";
import { SLITHER_DETECTOR_CLASS } from "../../apps/api/src/engine/capabilities.js";
import type { VerifiedTools } from "../../apps/api/src/engine/tools/tools-image.js";

export const FOUNDRY_CYCLE_TIMEOUT_MS = 120_000;
export const FOUNDRY_CONFIG = {
  runner: "runTemplateReproduction (C4, unchanged)", templates: Object.keys(TEMPLATES), registry_sha256: REGISTRY_SHA256, preregistration_digest: preregistrationDigest(),
  lead_sources: ["structural", "slither", "apex"], twin: "the vulnerable version's anchors also run on the fixed version", runs_per_lead: 2, timeout_ms: FOUNDRY_CYCLE_TIMEOUT_MS,
  network: "none (sandbox)", dropped_fields: "machine timing: forge's per-test and per-suite timings and the run time of each forge run", apex_leads: "T-AC-ROLE@1, judged by O-PROFIT-NET@1 (measurement, evidence: false)",
};

export type LeadSource = "structural" | "slither" | "apex";
export interface Lead { source: LeadSource; contract: string; function: string; engine_class: string; note: string }
/** one anchor to reproduce, with every lead that named it */
export interface Anchor { contract: string; function: string; cls: string; leads: Lead[] }
export type Verdict = "supports" | "weakens" | "inconclusive" | "measurement" | "abstained" | "tool_failed";
export interface LeadResult {
  anchor: { contract: string; function: string; cls: string }; sources: LeadSource[]; leads: Lead[];
  /** from the vulnerable version's leads (a twin check) or from this version's own leads */
  origin: "own" | "twin" | "own+twin";
  verdict: Verdict; code: string; template: string | null;
  /** APEX leads only: the O-PROFIT-NET@1 measurement (never evidence) */
  apex_profit: { fired: boolean | null; code: string } | null;
  run: StableRun;
}
export interface Unrunnable { source: LeadSource; contract: string; function: string; engine_class: string; reason: string }
export interface FoundryRecord { schema: "agentsmith-brain-cycle-foundry/1"; leads: LeadResult[]; unrunnable: Unrunnable[] }

// ------------------------------------------------------------------------------------------------ leads
/** the template class an engine's class reproduces under, or null when no frozen template covers it */
export const templateClass = (engineClass: string): string | null => {
  const c = engineClass === "arithmetic" ? "integer-overflow" : engineClass;
  return templateFor(c) ? c : null;
};
export function structuralLeads(raw: string | null): Lead[] {
  if (!raw) return [];
  const doc = JSON.parse(raw) as { findings?: Array<{ class: string; contract?: string; function?: string; line?: number }> };
  return (doc.findings ?? []).filter((f) => f.contract && f.function).map((f) => ({ source: "structural" as const, contract: f.contract!, function: f.function!, engine_class: f.class, note: `finding at line ${f.line ?? "?"}` }));
}
export function slitherLeads(raw: string | null): Lead[] {
  if (!raw) return [];
  const doc = JSON.parse(raw) as { results?: { detectors?: Array<{ check?: string; elements?: Array<{ type?: string; name?: string; type_specific_fields?: { parent?: { name?: string; type?: string } } }> }> } };
  const out: Lead[] = [];
  for (const d of doc.results?.detectors ?? []) {
    const cls = SLITHER_DETECTOR_CLASS[d.check ?? ""]; if (!cls) continue; // unmapped detectors are counted elsewhere, never leads
    const fn = (d.elements ?? []).find((e) => e.type === "function" && e.name && e.type_specific_fields?.parent?.name);
    if (fn) out.push({ source: "slither", contract: fn.type_specific_fields!.parent!.name!, function: fn.name!, engine_class: cls, note: `detector ${d.check}` });
  }
  return out;
}
export function apexLeads(violations: ReadonlyArray<{ contract: string; function: string; candidate: string }>): Lead[] {
  return violations.filter((v) => v.function).map((v) => ({ source: "apex" as const, contract: v.contract, function: v.function, engine_class: "apex-value", note: `invariant ${v.candidate} (unvalidated)` }));
}
/** Groups leads into anchors. APEX leads reproduce under T-AC-ROLE@1 (access-control); a lead whose class no template covers is unrunnable. */
export function anchorsOf(leads: readonly Lead[]): { anchors: Anchor[]; unrunnable: Unrunnable[] } {
  const by = new Map<string, Anchor>(); const unrunnable: Unrunnable[] = [];
  for (const l of leads) {
    const cls = l.source === "apex" ? "access-control" : templateClass(l.engine_class);
    if (!cls) { unrunnable.push({ source: l.source, contract: l.contract, function: l.function, engine_class: l.engine_class, reason: `no frozen template for class ${l.engine_class}` }); continue; }
    const k = `${l.contract}\u0000${l.function}\u0000${cls}`;
    const a = by.get(k) ?? by.set(k, { contract: l.contract, function: l.function, cls, leads: [] }).get(k)!;
    if (!a.leads.some((x) => x.source === l.source && x.engine_class === l.engine_class && x.note === l.note)) a.leads.push(l);
  }
  const key = (a: Anchor) => `${a.contract}.${a.function}:${a.cls}`;
  const u = [...new Map(unrunnable.map((x) => [`${x.source}:${x.contract}.${x.function}:${x.engine_class}`, x])).values()];
  return { anchors: [...by.values()].sort((a, b) => key(a).localeCompare(key(b))), unrunnable: u.sort((a, b) => `${a.source}${a.contract}${a.function}${a.engine_class}`.localeCompare(`${b.source}${b.contract}${b.function}${b.engine_class}`)) };
}

// ------------------------------------------------------------------------------------------------ runs
/** the TemplateRun without the machine-dependent fields; forge's raw JSON kept whole otherwise */
export type StableRun = Omit<TemplateRun, "rawOutputs" | "forge"> & { rawOutputs: string[]; forge: (Omit<NonNullable<TemplateRun["forge"]>, "runs"> & { runs: Array<Omit<NonNullable<TemplateRun["forge"]>["runs"][number], "duration_ms" | "raw_output_sha256"> & { raw_output_sha256: string }> }) | null };
const dropDuration = (v: unknown): unknown => Array.isArray(v) ? v.map(dropDuration) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== "duration").map(([k, x]) => [k, dropDuration(x)])) : v;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export function stableRun(r: TemplateRun): StableRun {
  const outs = r.rawOutputs.map((o) => { try { return JSON.stringify(dropDuration(JSON.parse(o))); } catch { return o; } });
  return { ...r, rawOutputs: outs, forge: r.forge ? { ...r.forge, runs: r.forge.runs.map(({ duration_ms: _d, raw_output_sha256: _h, ...x }, i) => ({ ...x, raw_output_sha256: sha(outs[i] ?? "") })) } : null };
}
export type FoundryRunner = (input: { files: Array<{ path: string; content: Buffer }>; anchor: { file: string; contract: string; function: string }; cls: string }) => Promise<TemplateRun>;
export function foundryRunner(image: VerifiedTools): FoundryRunner {
  return async (input) => {
    const { runTemplateReproduction } = await import("../../apps/api/src/engine/reproduction/run-template.js");
    return runTemplateReproduction({ ...input, image, timeoutMs: FOUNDRY_CYCLE_TIMEOUT_MS });
  };
}
export function verdictOf(a: Pick<Anchor, "leads">, r: StableRun): { verdict: Verdict; code: string; apex_profit: LeadResult["apex_profit"] } {
  const apexOnly = a.leads.every((l) => l.source === "apex"); const hasApex = a.leads.some((l) => l.source === "apex");
  const profit = hasApex && r.derived ? (({ fired, code }) => ({ fired, code }))(apexProfitMeasurement(r.derived.observations)) : hasApex ? { fired: null, code: r.status } : null;
  if (r.status === "abstained") return { verdict: "abstained", code: r.abstention?.code ?? "abstained", apex_profit: profit };
  if (r.status === "tool_failed") return { verdict: "tool_failed", code: r.failure?.code ?? "tool_failed", apex_profit: profit };
  if (apexOnly) return { verdict: profit?.fired === true ? "supports" : profit?.fired === false ? "weakens" : "inconclusive", code: `O-PROFIT-NET@1 ${profit?.code ?? "harness_failed"} (measurement)`, apex_profit: profit };
  return { verdict: r.derived!.outcome, code: r.derived!.code, apex_profit: profit };
}

/** The anchors of one version through the runner, with a cache keyed by everything that determines the result. */
export async function reproduceVersion(input: {
  path: string; text: string; inputManifest: string; own: Lead[]; twin: Anchor[]; run: FoundryRunner; lockSha256: string;
  cache: Record<string, StableRun>; onFresh: () => void;
}): Promise<FoundryRecord> {
  const own = anchorsOf(input.own);
  const merged = new Map<string, { a: Anchor; origin: LeadResult["origin"] }>();
  for (const a of own.anchors) merged.set(`${a.contract}.${a.function}:${a.cls}`, { a, origin: "own" });
  for (const a of input.twin) { const k = `${a.contract}.${a.function}:${a.cls}`; const m = merged.get(k); merged.set(k, m ? { a: { ...m.a, leads: [...m.a.leads, ...a.leads.filter((l) => !m.a.leads.some((x) => x.source === l.source && x.note === l.note))] }, origin: "own+twin" } : { a, origin: "twin" }); }
  const leads: LeadResult[] = [];
  for (const [k, { a, origin }] of [...merged].sort(([x], [y]) => x.localeCompare(y))) {
    const ck = `${input.lockSha256}:${REGISTRY_SHA256}:${preregistrationDigest()}:${input.inputManifest}:${k}`;
    if (!input.cache[ck]) { input.cache[ck] = stableRun(await input.run({ files: [{ path: input.path, content: Buffer.from(input.text, "utf8") }], anchor: { file: input.path, contract: a.contract, function: a.function }, cls: a.cls })); input.onFresh(); }
    const r = input.cache[ck]!; const v = verdictOf(a, r);
    leads.push({ anchor: { contract: a.contract, function: a.function, cls: a.cls }, sources: [...new Set(a.leads.map((l) => l.source))].sort(), leads: a.leads, origin, verdict: v.verdict, code: v.code, template: r.author.template, apex_profit: v.apex_profit, run: r });
  }
  return { schema: "agentsmith-brain-cycle-foundry/1", leads, unrunnable: own.unrunnable };
}

/** The cell's state and words for one version's record. */
export function foundryCellOf(rec: FoundryRecord): { state: "ran" | "abstained" | "not_applicable"; code: string | null; outcome: string | null; detail: string } {
  const unrun = rec.unrunnable.length ? `; ${rec.unrunnable.length} lead(s) with no template (${[...new Set(rec.unrunnable.map((u) => u.engine_class))].sort().join(", ")})` : "";
  if (!rec.leads.length) return { state: "not_applicable", code: null, outcome: null, detail: `no lead a frozen template covers${unrun}` };
  const count = (v: Verdict) => rec.leads.filter((l) => l.verdict === v).length;
  const executed = rec.leads.filter((l) => l.verdict !== "abstained" && l.verdict !== "tool_failed");
  const tally = (["supports", "weakens", "inconclusive", "measurement", "abstained", "tool_failed"] as const).filter((v) => count(v)).map((v) => `${v} ${count(v)}`).join(", ");
  const detail = `${rec.leads.length} anchor(s): ${tally}${unrun}`;
  if (!executed.length) return { state: "abstained", code: [...new Set(rec.leads.map((l) => `${l.verdict === "tool_failed" ? "tool_failed:" : ""}${l.code}`))].sort().join(","), outcome: null, detail };
  const outcome = count("supports") ? "supports" : count("weakens") ? "weakens" : count("measurement") ? "measurement" : "inconclusive";
  return { state: "ran", code: null, outcome, detail };
}

export const FOUNDRY_CACHE = "raw-cache-foundry.json";
export const readFoundryCache = (store: string): Record<string, StableRun> => { const f = join(store, FOUNDRY_CACHE); return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Record<string, StableRun>) : {}; };
export const writeFoundryCache = (store: string, c: Record<string, StableRun>): void => writeFileSync(join(store, FOUNDRY_CACHE), JSON.stringify(c));
