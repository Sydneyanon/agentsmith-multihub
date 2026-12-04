/**
 * The Brain over the five engines' cells (Stage 3C and 3D): engine selection, evidence comparison and weakness detection.
 *
 * Inputs are only the cycle's cells and raw output (cells.ts) and the Library's labels. Nothing here runs an engine, and nothing here can
 * change an engine, a policy, a threshold or a promotion: every function is pure and returns records.
 *
 * Selection: why each engine was selected, skipped or unable to run on each version, by the fixed rules of SELECTION_RULES.
 * Comparison: one unit per (entry, version, contract, function). Each unit lists what every engine raised there and what Foundry's
 *   reproduction said, counts INDEPENDENT analysis families (Structural, Weirdness and APEX share the Solidity parser family and count
 *   once; Slither is its own family; Foundry is execution) and gets one plain status: lead, question, suspected vulnerability,
 *   reproduced vulnerability, false positive or unresolved result. A confirmed finding needs the owner: the cycle never confirms one.
 * Measurements: per engine and Library class, true and false positives and misses against the Library labels, with abstentions apart.
 * Weaknesses: the fixed rules of WEAKNESS_RULES over those measurements, each with the cells that are its evidence.
 */
import { createHash } from "node:crypto";
import type { Entry } from "../../apps/api/src/library/types.js";
import { SLITHER_DETECTOR_CLASS } from "../../apps/api/src/engine/capabilities.js";
import { outcomeOf } from "../../apps/api/src/library/classes.js";
import { executedCell, type Cell, type RawStore } from "./cells.js";
import type { ApexViolation } from "./apex.js";
import { summariseShadow } from "./apex.js";
import type { FoundryRecord, LeadResult } from "./foundry.js";
import { ENGINE_IDS, type EngineId } from "./engines.js";
import type { ShadowResult } from "../../apps/api/src/apex/shadow.js";

export const BRAIN_RULES_VERSION = "brain-stage3/1";
export const FAMILY: Record<EngineId, "parser" | "slither" | "execution"> = { structural: "parser", weirdness: "parser", apex: "parser", slither: "slither", foundry: "execution" };
export const FAMILY_NOTE = "Structural, Weirdness and APEX read the code through the same Solidity parser family and count as ONE independent source; Slither is a second; Foundry (execution) is a third. A unit raised by Structural and APEX alone has one independent source, not two.";

// ------------------------------------------------------------------------------------------------ selection (3C)
export const SELECTION_RULES = [
  "Structural, Weirdness and APEX: selected for every version with Solidity source (in-process, milliseconds to seconds).",
  "Slither: selected for every version with Solidity source when the tools image is verified; otherwise unable.",
  "Foundry: selected only where Structural, Slither or APEX left a lead (contract, function, class) that a frozen template covers, and on the fixed twin of each such version; skipped where there is no such lead; unable without the verified tools image.",
  "Every engine: skipped on an entry that stores no Solidity source.",
] as const;
export type Decision = "selected" | "skipped" | "unable";
export interface Selection { cell: string; entry: string; version: string; engine: EngineId; decision: Decision; ran: boolean; reason: string }
export function selectionOf(cells: readonly Cell[]): Selection[] {
  return cells.map((c) => {
    const base = { cell: c.id, entry: c.entry, version: c.version, engine: c.engine, ran: executedCell(c) };
    if (c.state === "not_run" && c.code === "no_source") return { ...base, decision: "skipped" as const, reason: "the entry stores no Solidity source" };
    if (c.state === "not_run") return { ...base, decision: "unable" as const, reason: c.code === "tools_image_unverified" ? "the tools image is not verified" : `not run: ${c.code}` };
    if (c.state === "not_applicable") return { ...base, decision: "skipped" as const, reason: c.detail ?? "not applicable" };
    if (c.state === "failed") return { ...base, decision: "unable" as const, reason: `its record failed a provenance check: ${c.code}` };
    const why = c.engine === "foundry" ? `selected for its leads: ${c.detail}` : "selected: every version with source";
    return { ...base, decision: "selected" as const, reason: c.state === "abstained" ? `${why}; the engine abstained (${c.code})` : why };
  });
}

// ------------------------------------------------------------------------------------------------ comparison (3C)
export type UnitStatus = "lead" | "question" | "suspected vulnerability" | "reproduced vulnerability" | "false positive" | "unresolved result";
export interface Raised { engine: EngineId; family: string; class: string; note: string }
export interface Reproduction { cls: string; verdict: string; code: string; template: string | null; sources: string[]; origin: string; evidence: boolean }
export interface Unit {
  key: string; entry: string; version: "vulnerable" | "fixed"; label_class: string; contract: string; function: string;
  raised: Raised[]; reproduction: Reproduction[];
  /** independent analysis families that raised something here (parser, slither); execution is counted separately */
  analysis_families: string[]; reproduced: boolean;
  status: UnitStatus; why: string;
}
const parseRaw = <T>(raw: RawStore, engine: keyof RawStore, c: Cell | undefined): T | null => { const h = c?.provenance.output.sha256; const t = h ? raw[engine].get(h) : undefined; return t ? (JSON.parse(t) as T) : null; };
/** what each engine raised on one version, located at (contract, function) */
export function raisedOn(cells: readonly Cell[], raw: RawStore, entry: string, version: string): Array<Raised & { contract: string; function: string }> {
  const at = (e: EngineId) => cells.find((c) => c.entry === entry && c.version === version && c.engine === e && executedCell(c));
  const out: Array<Raised & { contract: string; function: string }> = [];
  for (const f of parseRaw<{ findings: Array<{ class: string; contract?: string; function?: string; line?: number }> }>(raw, "structural", at("structural"))?.findings ?? [])
    if (f.contract && f.function) out.push({ engine: "structural", family: FAMILY.structural, class: f.class, note: `line ${f.line ?? "?"}`, contract: f.contract, function: f.function });
  for (const d of parseRaw<{ results?: { detectors?: Array<{ check?: string; elements?: Array<{ type?: string; name?: string; type_specific_fields?: { parent?: { name?: string } } }> }> } }>(raw, "slither", at("slither"))?.results?.detectors ?? []) {
    const fn = (d.elements ?? []).find((e) => e.type === "function" && e.name && e.type_specific_fields?.parent?.name);
    if (fn) out.push({ engine: "slither", family: FAMILY.slither, class: SLITHER_DETECTOR_CLASS[d.check ?? ""] ?? `unmapped:${d.check}`, note: `detector ${d.check}`, contract: fn.type_specific_fields!.parent!.name!, function: fn.name! });
  }
  for (const q of parseRaw<{ questions: Array<{ rule: string; class: string; contract: string; function: string }> }>(raw, "weirdness", at("weirdness"))?.questions ?? [])
    out.push({ engine: "weirdness", family: FAMILY.weirdness, class: q.class, note: `question ${q.rule}`, contract: q.contract, function: q.function });
  const ap = parseRaw<ShadowResult>(raw, "apex", at("apex"));
  for (const v of ap ? summariseShadow(ap).violations : []) out.push({ engine: "apex", family: FAMILY.apex, class: "apex-value", note: `${v.candidate} (unvalidated)`, contract: v.contract, function: v.function });
  return out;
}
export const foundryOn = (cells: readonly Cell[], raw: RawStore, entry: string, version: string): FoundryRecord | null =>
  parseRaw<FoundryRecord>(raw, "foundry", cells.find((c) => c.entry === entry && c.version === version && c.engine === "foundry" && executedCell(c)));
/** a reproduction counts as evidence only from an evidence template (not T-OVF-WRAP@1) and not as an APEX-only profit measurement */
export const evidenceOf = (l: Pick<LeadResult, "verdict" | "template" | "sources">): boolean => l.verdict === "supports" && l.template !== "T-OVF-WRAP@1" && !(l.sources.length === 1 && l.sources[0] === "apex");

export function compareUnits(entries: readonly Entry[], cells: readonly Cell[], raw: RawStore): Unit[] {
  const units: Unit[] = [];
  for (const e of entries) for (const version of ["vulnerable", "fixed"] as const) {
    if (!cells.some((c) => c.entry === e.id && c.version === version)) continue;
    const by = new Map<string, Unit>();
    const get = (contract: string, fn: string) => { const k = `${e.id}/${version}/${contract}.${fn}`; return by.get(k) ?? by.set(k, { key: k, entry: e.id, version, label_class: e.class, contract, function: fn, raised: [], reproduction: [], analysis_families: [], reproduced: false, status: "lead", why: "" }).get(k)!; };
    for (const r of raisedOn(cells, raw, e.id, version)) { const { contract, function: fn, ...x } = r; get(contract, fn).raised.push(x); }
    for (const l of foundryOn(cells, raw, e.id, version)?.leads ?? []) get(l.anchor.contract, l.anchor.function).reproduction.push({ cls: l.anchor.cls, verdict: l.verdict, code: l.code, template: l.template, sources: l.sources, origin: l.origin, evidence: evidenceOf(l) });
    for (const u of by.values()) units.push(u);
  }
  const twinOf = new Map(units.map((u) => [u.key, u]));
  for (const u of units) {
    u.analysis_families = [...new Set(u.raised.filter((r) => r.family !== "execution").map((r) => r.family))].sort();
    u.reproduced = u.reproduction.some((r) => r.evidence);
    const nonQuestion = u.raised.filter((r) => r.engine !== "weirdness");
    // on a fixed version, Structural and Slither count only when they raise the entry's own class (the study's rule); APEX claims no class, so any violation there counts
    const onFixed = nonQuestion.filter((r) => r.engine === "apex" || ((r.engine === "structural" || r.engine === "slither") && outcomeOf(r.engine, u.label_class, "fixed", [r.class]) === "false-alarm"));
    const attempted = u.reproduction.filter((r) => r.verdict !== "abstained");
    if (u.version === "fixed" && (onFixed.length || u.reproduced)) { u.status = "false positive"; u.why = `raised on the fixed version, which the Library labels free of the ${u.label_class} bug (${[...new Set([...onFixed.map((r) => r.engine), ...(u.reproduced ? ["foundry"] : [])])].join(", ")})`; continue; }
    if (u.version === "fixed" && nonQuestion.length) { u.status = "lead"; u.why = `on the fixed version, a different class than the fixed bug (${nonQuestion.map((r) => `${r.engine}: ${r.class}`).join(", ")}); the Library says nothing about it`; continue; }
    if (u.version === "fixed") { u.status = "question"; u.why = "only Weirdness asked a question here; a question is not a claim"; continue; }
    if (u.reproduced) {
      const twin = twinOf.get(u.key.replace("/vulnerable/", "/fixed/"));
      if (twin?.reproduced) { u.status = "unresolved result"; u.why = "Foundry's frozen template also succeeds on the fixed version, so the reproduction does not separate the bug from its fix"; }
      else { u.status = "reproduced vulnerability"; u.why = `Foundry's frozen template supports it on the vulnerable version${twin ? " and not on the fixed version" : " (the entry stores no fixed version to check)"}; independent analysis families: ${u.analysis_families.join(", ") || "none"}`; }
      continue;
    }
    if (!nonQuestion.length) { u.status = "question"; u.why = "only Weirdness asked a question here; a question is not a claim"; continue; }
    if (attempted.some((r) => r.verdict === "inconclusive" || r.verdict === "tool_failed")) { u.status = "unresolved result"; u.why = `Foundry tried and could not decide (${attempted.map((r) => r.code).join(", ")})`; continue; }
    const fams = u.analysis_families.filter((f) => f !== "execution");
    u.status = fams.length >= 2 ? "suspected vulnerability" : "lead";
    u.why = `${fams.length} independent analysis famil${fams.length === 1 ? "y" : "ies"} (${fams.join(", ")})${attempted.length ? `; Foundry: ${attempted.map((r) => `${r.verdict} (${r.code})`).join(", ")}` : u.reproduction.length ? "; Foundry could not apply a template" : "; no Foundry template for it"}`;
  }
  return units.sort((a, b) => a.key.localeCompare(b.key));
}

// ------------------------------------------------------------------------------------------------ measurements (3C)
export interface ClassScore { class: string; tp: number; fn: number; fp: number; tn: number; abstained: number; out_of_scope: number }
export interface EngineScore {
  engine: EngineId; family: string; executed: number; abstained: number; not_run: number;
  /** Structural and Slither only: per Library class, against the Library labels (fp = raised on a fixed version) */
  by_class: ClassScore[];
  /** every engine: versions where it raised anything, vulnerable and fixed */
  fired_vulnerable: number; fired_fixed: number;
  /** pairs with both versions executed: separates = raised on vulnerable only */
  pairs: { separates: number; both: number; neither: number; fixed_only: number; not_executed: number };
}
/** Structural and Slither: raised the entry's own class (the study's outcome); Weirdness, APEX: raised anything (they claim no Library class); Foundry: supports */
const raisedSomething = (c: Cell): boolean => c.state === "ran" && (c.engine === "structural" || c.engine === "slither" ? c.outcome === "detected" || c.outcome === "false-alarm" : c.engine === "weirdness" ? c.outcome === "flagged" : c.engine === "apex" ? c.outcome === "fired" : c.outcome === "supports");
export function engineScores(entries: readonly Entry[], cells: readonly Cell[]): EngineScore[] {
  const cls = new Map(entries.map((e) => [e.id, e.class]));
  return ENGINE_IDS.map((engine) => {
    const mine = cells.filter((c) => c.engine === engine && c.version !== "none");
    const by = new Map<string, ClassScore>();
    if (engine === "structural" || engine === "slither") for (const c of mine) {
      const k = cls.get(c.entry) ?? "unknown"; const s = by.get(k) ?? by.set(k, { class: k, tp: 0, fn: 0, fp: 0, tn: 0, abstained: 0, out_of_scope: 0 }).get(k)!;
      if (c.state === "abstained") s.abstained++;
      else if (c.state !== "ran") continue;
      else if (c.outcome === "detected") s.tp++; else if (c.outcome === "false-alarm") s.fp++;
      else if (c.outcome === "missed") { if (c.in_scope) s.fn++; else s.out_of_scope++; }
      else s.tn++;
    }
    const pairs = { separates: 0, both: 0, neither: 0, fixed_only: 0, not_executed: 0 };
    for (const e of entries) {
      const v = mine.find((c) => c.entry === e.id && c.version === "vulnerable"); const f = mine.find((c) => c.entry === e.id && c.version === "fixed");
      if (!v || !f) continue;
      if (!executedCell(v) || !executedCell(f)) { pairs.not_executed++; continue; }
      const a = raisedSomething(v); const b = raisedSomething(f);
      if (a && !b) pairs.separates++; else if (a && b) pairs.both++; else if (!a && b) pairs.fixed_only++; else pairs.neither++;
    }
    return { engine, family: FAMILY[engine], executed: mine.filter(executedCell).length, abstained: mine.filter((c) => c.state === "abstained").length, not_run: mine.filter((c) => c.state === "not_run" || c.state === "not_applicable").length,
      by_class: [...by.values()].sort((a, b) => a.class.localeCompare(b.class)),
      fired_vulnerable: mine.filter((c) => c.version === "vulnerable" && raisedSomething(c)).length, fired_fixed: mine.filter((c) => c.version === "fixed" && raisedSomething(c)).length, pairs };
  });
}
/** Foundry's reproduction outcome per lead source: how often each engine's leads were supported, weakened, left open or not reproducible */
export function reproductionBySource(cells: readonly Cell[], raw: RawStore): Array<{ source: string; version: string; anchors: number; supports: number; weakens: number; inconclusive: number; measurement: number; abstained: number; tool_failed: number; unrunnable: number }> {
  const rows = new Map<string, { source: string; version: string; anchors: number; supports: number; weakens: number; inconclusive: number; measurement: number; abstained: number; tool_failed: number; unrunnable: number }>();
  const row = (source: string, version: string) => { const k = `${source}/${version}`; return rows.get(k) ?? rows.set(k, { source, version, anchors: 0, supports: 0, weakens: 0, inconclusive: 0, measurement: 0, abstained: 0, tool_failed: 0, unrunnable: 0 }).get(k)!; };
  for (const c of cells) {
    if (c.engine !== "foundry" || !executedCell(c)) continue;
    const rec = parseRaw<FoundryRecord>(raw, "foundry", c); if (!rec) continue;
    for (const l of rec.leads) for (const s of l.sources) { const r = row(s, c.version); r.anchors++; r[l.verdict]++; }
    for (const u of rec.unrunnable) row(u.source, c.version).unrunnable++;
  }
  return [...rows.values()].sort((a, b) => `${a.source}${a.version}`.localeCompare(`${b.source}${b.version}`));
}

// ------------------------------------------------------------------------------------------------ weaknesses (3D)
export const WEAKNESS_RULES = {
  "W-FIXED-FIRES": "an engine raises the entry's class (Structural, Slither) or anything (Weirdness, APEX, Foundry: they claim no Library class) on at least 1 fixed version, which the Library labels free of the entry's bug",
  "W-NO-SEPARATION": "an engine raises on both versions in at least half of the pairs where it raised anything (it does not tell a bug from its fix)",
  "W-MISS": "Structural or Slither misses an in-scope Library class on at least half of at least 3 executed vulnerable versions",
  "W-ABSTAIN": "an engine abstains on at least 20% of the versions it was selected for (the most frequent reason named)",
  "W-FOUNDRY-REACH": "Foundry's frozen templates cannot be applied to at least 20% of the anchors it was given (abstention reasons counted)",
  "W-UNMAPPED": "a Slither detector not mapped to any class fires on at least 3 vulnerable versions of one Library class, and on that class's versions at least twice as often (as a share) as on all other classes' versions",
} as const;
export type WeaknessKind = keyof typeof WEAKNESS_RULES;
export interface Weakness { id: string; kind: WeaknessKind; engine: EngineId; class: string | null; summary: string; numbers: Record<string, number>; evidence: string[] }
const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
export function detectWeaknesses(entries: readonly Entry[], cells: readonly Cell[], raw: RawStore, scores: readonly EngineScore[]): Weakness[] {
  const out: Weakness[] = []; const cls = new Map(entries.map((e) => [e.id, e.class]));
  for (const s of scores) {
    const mine = cells.filter((c) => c.engine === s.engine && c.version !== "none");
    const firedFixed = mine.filter((c) => c.version === "fixed" && raisedSomething(c));
    if (firedFixed.length) out.push({ id: `W-FIXED-FIRES/${s.engine}`, kind: "W-FIXED-FIRES", engine: s.engine, class: null, summary: `${s.engine} raised something on ${firedFixed.length} fixed version(s)`, numbers: { fixed_versions_raised: firedFixed.length, pairs_separated: s.pairs.separates }, evidence: firedFixed.map((c) => c.id) });
    const raisedPairs = s.pairs.separates + s.pairs.both + s.pairs.fixed_only;
    if (raisedPairs && s.pairs.both / raisedPairs >= 0.5) out.push({ id: `W-NO-SEPARATION/${s.engine}`, kind: "W-NO-SEPARATION", engine: s.engine, class: null, summary: `${s.engine} raised on both versions in ${s.pairs.both} of ${raisedPairs} pairs where it raised anything`, numbers: { ...s.pairs }, evidence: firedFixed.map((c) => c.id) });
    for (const k of s.by_class) { const n = k.tp + k.fn; if (n >= 3 && k.fn / n >= 0.5) out.push({ id: `W-MISS/${s.engine}/${k.class}`, kind: "W-MISS", engine: s.engine, class: k.class, summary: `${s.engine} missed ${k.class} on ${k.fn} of ${n} in-scope vulnerable versions`, numbers: { tp: k.tp, fn: k.fn }, evidence: mine.filter((c) => cls.get(c.entry) === k.class && c.outcome === "missed" && c.in_scope).map((c) => c.id) }); }
    const selected = mine.filter(executedCell);
    const abst = mine.filter((c) => c.state === "abstained");
    if (s.engine !== "foundry" && selected.length && abst.length / selected.length >= 0.2) {
      const why = new Map<string, number>(); for (const c of abst) for (const k of (c.code ?? "").split(",")) why.set(k, (why.get(k) ?? 0) + 1);
      out.push({ id: `W-ABSTAIN/${s.engine}`, kind: "W-ABSTAIN", engine: s.engine, class: null, summary: `${s.engine} abstained on ${abst.length} of ${selected.length} versions; most often: ${top(why).slice(0, 3).map(([k, n]) => `${k} (${n})`).join(", ")}`, numbers: { abstained: abst.length, selected: selected.length }, evidence: abst.map((c) => c.id) });
    }
  }
  // Foundry reach, per abstention reason over anchors
  const reasons = new Map<string, number>(); let anchors = 0; const ev: string[] = [];
  for (const c of cells) {
    if (c.engine !== "foundry" || !executedCell(c)) continue;
    const rec = parseRaw<FoundryRecord>(raw, "foundry", c); if (!rec) continue;
    for (const l of rec.leads) { anchors++; if (l.verdict === "abstained") { const r = l.run.abstention?.reason ?? l.code; reasons.set(r, (reasons.get(r) ?? 0) + 1); ev.push(`${c.id}#${l.anchor.contract}.${l.anchor.function}`); } }
  }
  const blocked = [...reasons.values()].reduce((a, b) => a + b, 0);
  if (anchors && blocked / anchors >= 0.2) out.push({ id: "W-FOUNDRY-REACH/foundry", kind: "W-FOUNDRY-REACH", engine: "foundry", class: null, summary: `the frozen templates could not be applied to ${blocked} of ${anchors} anchors; most often: ${top(reasons).slice(0, 3).map(([k, n]) => `${k} (${n})`).join("; ")}`,
    numbers: Object.fromEntries([["anchors", anchors], ["blocked", blocked], ...top(reasons).map(([k, n]) => [`reason: ${k}`, n] as [string, number])]), evidence: ev });
  // unmapped Slither detectors firing on one class
  const fires = new Map<string, Set<string>>(); const ran = new Map<string, number>();
  for (const c of cells) {
    if (c.engine !== "slither" || c.state !== "ran" || c.version !== "vulnerable") continue;
    ran.set(cls.get(c.entry)!, (ran.get(cls.get(c.entry)!) ?? 0) + 1);
    const doc = parseRaw<{ results?: { detectors?: Array<{ check?: string }> } }>(raw, "slither", c);
    for (const d of new Set((doc?.results?.detectors ?? []).map((x) => x.check ?? "").filter((k) => k && !SLITHER_DETECTOR_CLASS[k]))) { const k = `${cls.get(c.entry)}\u0000${d}`; (fires.get(k) ?? fires.set(k, new Set()).get(k)!).add(c.id); }
  }
  const total = [...ran.values()].reduce((a, b) => a + b, 0);
  const firesOn = (d: string) => [...fires].filter(([k]) => k.endsWith(`\u0000${d}`)).reduce((a, [, ids]) => a + ids.size, 0);
  for (const [k, ids] of [...fires].sort(([a], [b]) => a.localeCompare(b))) {
    const [c, d] = k.split("\u0000") as [string, string]; const own = ids.size / (ran.get(c) ?? 1); const others = (firesOn(d) - ids.size) / Math.max(1, total - (ran.get(c) ?? 0));
    if (ids.size >= 3 && own >= 2 * others) out.push({ id: `W-UNMAPPED/slither/${c}/${d}`, kind: "W-UNMAPPED", engine: "slither", class: c, summary: `Slither detector ${d} fires on ${ids.size} of ${ran.get(c)} vulnerable ${c} versions (${Math.round(own * 100)}%; ${Math.round(others * 100)}% of other classes' versions) but is mapped to no class`, numbers: { versions: ids.size, class_versions: ran.get(c) ?? 0, share_pct: Math.round(own * 100), other_share_pct: Math.round(others * 100) }, evidence: [...ids].sort() });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export const digest = (x: unknown): string => createHash("sha256").update(JSON.stringify(x)).digest("hex");
export type { ApexViolation };
