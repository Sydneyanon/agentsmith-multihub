/**
 * Stage 4B: the Brain's connected investigation memory.
 *
 * One MEMORY RECORD per investigated location (entry, version, contract, function), built from a Brain cycle's comparison units
 * (brain.json), cells and raw output. Records are:
 *   - identified by a STABLE id (a hash of the location, never of the content), so the same location keeps its id across runs;
 *   - VERSIONED: every change of content appends a new version that names the previous version's content hash; nothing is
 *     overwritten or removed (an append-only JSON-lines ledger, verified on read);
 *   - given one STATUS from a fixed vocabulary (MEMORY_STATUSES) by fixed rules (statusOf), never "confirmed" by the cycle: a
 *     confirmed finding needs the owner's review and an evidence reference;
 *   - carrying PROVENANCE: the cycle records' hashes, the engines and templates, the rule versions, and whether the code is synthetic;
 *   - carrying a BEHAVIOUR description of the code (behaviourOf): what the functions do (calls, value, guards, writes, randomness and
 *     time sources), read from the shared protocol model, with no identifiers, so that memory is retrieved by what code does and not by
 *     what it is called.
 *
 * Nothing here runs an engine, changes an engine, or reads sealed material. Every function is pure.
 */
import { createHash } from "node:crypto";
import { buildProtocolModel, type ProtocolModel } from "../../../apps/api/src/analysis/solidity/protocol-model.js";
import { buildSharedModel, type SharedProtocolModel } from "../../../apps/api/src/analysis/solidity/shared-model.js";
import type { Entry } from "../../../apps/api/src/library/types.js";
import type { Unit, UnitStatus } from "../brain.js";

export const MEMORY_SCHEMA = "agentsmith-investigation-memory/1" as const;
export const MEMORY_RULES_VERSION = "memory-rules/1";
export const BEHAVIOUR_VERSION = "behaviour-features/1";
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
/** canonical JSON: keys sorted at every level, so a content hash does not depend on construction order */
export const canonical = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

// ------------------------------------------------------------------------------------------------ statuses
export const MEMORY_STATUSES = ["confirmed", "reproduced", "suspected", "refuted", "false_positive", "inconclusive", "abstained"] as const;
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];
export const STATUS_RULES = [
  "confirmed: never set by the cycle; only the owner's review with an evidence reference can set it (none exist).",
  "reproduced: the unit's status is 'reproduced vulnerability' (a frozen evidence template supports it on the vulnerable version and not on the fixed twin).",
  "false_positive: the unit's status is 'false positive' (raised on a fixed version the Library labels free of the bug, or reproduced there).",
  "refuted: Foundry executed a frozen template here and every executed verdict is 'weakens' (the mechanism was rejected or the consequence not shown), with no support.",
  "abstained: no engine raised a claim here and every Foundry attempt abstained or failed to run: nothing was measured.",
  "inconclusive: the unit is 'unresolved result', or only Weirdness asked a question (a question is not a claim).",
  "suspected: otherwise (a lead or a suspected vulnerability from analysis engines, not reproduced).",
] as const;
export function statusOf(u: Pick<Unit, "status" | "raised" | "reproduction">): { status: MemoryStatus; basis: string } {
  if (u.status === "reproduced vulnerability") return { status: "reproduced", basis: STATUS_RULES[1] };
  if (u.status === "false positive") return { status: "false_positive", basis: STATUS_RULES[2] };
  const executed = u.reproduction.filter((r) => r.verdict !== "abstained" && r.verdict !== "tool_failed");
  if (executed.length && executed.every((r) => r.verdict === "weakens")) return { status: "refuted", basis: STATUS_RULES[3] };
  const claims = u.raised.filter((r) => r.engine !== "weirdness");
  if (!claims.length && u.reproduction.length && !executed.length && !u.raised.length) return { status: "abstained", basis: STATUS_RULES[4] };
  if (u.status === "unresolved result" || u.status === "question") return { status: "inconclusive", basis: STATUS_RULES[5] };
  return { status: "suspected", basis: STATUS_RULES[6] };
}

// ------------------------------------------------------------------------------------------------ behaviour (retrieval key)
export const BEHAVIOUR_RULES = [
  "Per entry-point function of a deployable contract: visibility, mutability (payable/view/nonpayable), kind (function, constructor, fallback, receive), caller-guarded or not, has modifiers, writes state, and every non-internal call kind it makes (external, low-level-call, delegatecall, staticcall, send, transfer).",
  "Per function, the combinations: each call kind with guarded/unguarded and with writes/no-writes; payable with guarded/unguarded.",
  "Per version: the shared model's predicted features (block values, hashing, inline assembly, try, proxy) and upgradeability markers (delegatecall, initializer, implementation pointer), and whether a privileged role variable exists.",
  "No identifier, name, comment or string literal is ever a feature.",
] as const;
export type Behaviour = { version: typeof BEHAVIOUR_VERSION; status: "computed"; features: string[]; functions: number } | { version: typeof BEHAVIOUR_VERSION; status: "not_computed"; reason: string; features: [] };
export function behaviourFromModels(pm: ProtocolModel, sm: SharedProtocolModel | null): Behaviour {
  const deployable = new Set(pm.components.filter((c) => c.deployable).map((c) => c.id));
  const f = new Set<string>(); let n = 0;
  for (const fn of pm.functions) {
    if (!deployable.has(fn.component) || !fn.entryPoint) continue; n++;
    const guard = fn.callerGuarded ? "guarded" : "unguarded"; const writes = fn.stateWrites.length ? "writes" : "nowrites";
    const mut = /payable/.test(fn.mutability) ? "payable" : /view|pure|constant/.test(fn.mutability) ? "view" : "nonpayable";
    f.add(`fn:kind=${fn.kind}`); f.add(`fn:vis=${fn.visibility}`); f.add(`fn:mut=${mut}`); f.add(`fn:${guard}`); f.add(`fn:${writes}`);
    if (fn.modifiers.length) f.add("fn:modifiers");
    if (mut === "payable") f.add(`fn:payable+${guard}`);
    const kinds = new Set(pm.callEdges.filter((e) => e.from === fn.id && e.kind !== "internal" && e.kind !== "modifier" && e.kind !== "unresolved").map((e) => e.kind));
    for (const k of kinds) { f.add(`call:${k}`); f.add(`call:${k}+${guard}`); f.add(`call:${k}+${writes}`); }
  }
  if (sm) {
    const uf = sm.sections.unsupported_features; if (uf.status === "computed") for (const p of uf.predicted) f.add(`uses:${p.feature}`);
    const up = sm.sections.upgradeability; if (up.status === "computed") for (const m of up.markers) f.add(`upgrade:${m.kind}`);
    const ap = sm.sections.actors_permissions; if (ap.status === "computed" && ap.roles.length) f.add("role:privileged");
  }
  return { version: BEHAVIOUR_VERSION, status: "computed", features: [...f].sort(), functions: n };
}
export function behaviourOf(path: string, text: string): Behaviour {
  const sources = [{ path, text }];
  let pm: ReturnType<typeof buildProtocolModel>;
  try { pm = buildProtocolModel(sources); } catch (e) { return { version: BEHAVIOUR_VERSION, status: "not_computed", reason: `the protocol model could not be built: ${(e as Error).message.slice(0, 120)}`, features: [] }; }
  let sm: SharedProtocolModel | null = null;
  try { sm = buildSharedModel(sources, pm, { snapshot: { repository: "agentsmith-library", commit_sha: "0".repeat(40), manifest_sha256: sha(text) }, dependencies: null }).doc; } catch { sm = null; }
  return behaviourFromModels(pm.model, sm);
}
/** the words baseline: every identifier-like token of the source, lower-cased and split at camelCase and underscores */
export function wordsOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) for (const p of m[0].replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_]+/)) if (p.length > 1) out.add(p.toLowerCase());
  return [...out].sort();
}
export const jaccard = (a: readonly string[], b: readonly string[]): number => { if (!a.length && !b.length) return 0; const s = new Set(a); let i = 0; for (const x of b) if (s.has(x)) i++; return i / (s.size + b.length - i); };

// ------------------------------------------------------------------------------------------------ records and the ledger
export interface MemoryRecord {
  schema: typeof MEMORY_SCHEMA;
  /** stable: sha256 of the location only */
  id: string; version: number; content_sha256: string; previous_sha256: string | null;
  subject: { entry: string; version: "vulnerable" | "fixed"; contract: string; function: string; label_class: string; source: string; synthetic: boolean; code_sha256: string | null };
  status: MemoryStatus; status_basis: string; unit_status: UnitStatus; unit_why: string;
  evidence: { raised: Array<{ engine: string; family: string; class: string; note: string }>; reproduction: Array<{ cls: string; verdict: string; code: string; template: string | null; evidence: boolean }>; analysis_families: string[] };
  /** the owner's confirmation; always null from the cycle */
  confirmation: null;
  real_world_confirmed: false;
  provenance: { run_date: string; rules: string[]; cycle_records: Record<string, string> };
}
export const recordId = (u: Pick<Unit, "entry" | "version" | "contract" | "function">): string => `mem:${sha(`${u.entry}\u0000${u.version}\u0000${u.contract}\u0000${u.function}`).slice(0, 24)}`;
/** the content that a version covers: everything except the id, version and chain fields and the run's provenance */
export const contentOf = (r: Omit<MemoryRecord, "version" | "content_sha256" | "previous_sha256"> & Partial<Pick<MemoryRecord, "version" | "content_sha256" | "previous_sha256">>): string => {
  const { provenance: _p, version: _v, content_sha256: _c, previous_sha256: _s, ...x } = r; return canonical(x);
};

export function recordsFromUnits(input: { units: readonly Unit[]; entries: readonly Entry[]; codeSha: (entry: string, version: string) => string | null; runDate: string; cycleRecords: Record<string, string>; rules: string[] }): Array<Omit<MemoryRecord, "version" | "content_sha256" | "previous_sha256">> {
  const byId = new Map(input.entries.map((e) => [e.id, e]));
  return input.units.map((u) => {
    const e = byId.get(u.entry); const s = statusOf(u);
    return {
      schema: MEMORY_SCHEMA, id: recordId(u),
      subject: { entry: u.entry, version: u.version, contract: u.contract, function: u.function, label_class: u.label_class, source: e?.source ?? "unknown", synthetic: e?.source === "synthetic", code_sha256: input.codeSha(u.entry, u.version) },
      status: s.status, status_basis: s.basis, unit_status: u.status, unit_why: u.why,
      evidence: { raised: u.raised.map((r) => ({ engine: r.engine, family: r.family, class: r.class, note: r.note })), reproduction: u.reproduction.map((r) => ({ cls: r.cls, verdict: r.verdict, code: r.code, template: r.template, evidence: r.evidence })), analysis_families: u.analysis_families },
      confirmation: null as null, real_world_confirmed: false as const,
      provenance: { run_date: input.runDate, rules: [MEMORY_RULES_VERSION, ...input.rules], cycle_records: input.cycleRecords },
    };
  }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export type LedgerProblem = { line: number; problem: string };
export function parseLedger(text: string): { records: MemoryRecord[]; problems: LedgerProblem[] } {
  const records: MemoryRecord[] = []; const problems: LedgerProblem[] = []; const latest = new Map<string, MemoryRecord>();
  text.split("\n").forEach((l, i) => {
    if (!l.trim()) return;
    let r: MemoryRecord; try { r = JSON.parse(l) as MemoryRecord; } catch { problems.push({ line: i + 1, problem: "not JSON" }); return; }
    if (r.schema !== MEMORY_SCHEMA) problems.push({ line: i + 1, problem: `schema ${String(r.schema)}` });
    if (!(MEMORY_STATUSES as readonly string[]).includes(r.status)) problems.push({ line: i + 1, problem: `unknown status ${String(r.status)}` });
    if (r.status === "confirmed" && !r.confirmation) problems.push({ line: i + 1, problem: "confirmed without the owner's confirmation" });
    if (r.real_world_confirmed !== false && !r.confirmation) problems.push({ line: i + 1, problem: "real_world_confirmed without the owner's confirmation" });
    if (sha(contentOf(r)) !== r.content_sha256) problems.push({ line: i + 1, problem: "content hash does not match the content" });
    if (recordId(r.subject) !== r.id) problems.push({ line: i + 1, problem: "id does not match the location" });
    const prev = latest.get(r.id);
    if ((prev?.version ?? 0) + 1 !== r.version) problems.push({ line: i + 1, problem: `version ${r.version} after ${prev?.version ?? 0}` });
    if ((prev?.content_sha256 ?? null) !== r.previous_sha256) problems.push({ line: i + 1, problem: "previous_sha256 does not name the previous version" });
    if (prev && prev.content_sha256 === r.content_sha256) problems.push({ line: i + 1, problem: "a version identical to the previous one" });
    latest.set(r.id, r); records.push(r);
  });
  return { records, problems };
}
export const latestOf = (records: readonly MemoryRecord[]): Map<string, MemoryRecord> => { const m = new Map<string, MemoryRecord>(); for (const r of records) m.set(r.id, r); return m; };
/** appends a version for every record whose content changed (or is new); returns the lines to append. Never rewrites a line. */
export function appendRun(ledgerText: string, fresh: ReadonlyArray<Omit<MemoryRecord, "version" | "content_sha256" | "previous_sha256">>): { lines: string[]; added: number; changed: number; unchanged: number; problems: LedgerProblem[] } {
  const { records, problems } = parseLedger(ledgerText);
  if (problems.length) return { lines: [], added: 0, changed: 0, unchanged: 0, problems };
  const latest = latestOf(records); const lines: string[] = []; let added = 0; let changed = 0; let unchanged = 0;
  for (const f of fresh) {
    const c = sha(contentOf(f)); const prev = latest.get(f.id);
    if (prev?.content_sha256 === c) { unchanged++; continue; }
    if (prev) changed++; else added++;
    const r: MemoryRecord = { ...f, version: (prev?.version ?? 0) + 1, content_sha256: c, previous_sha256: prev?.content_sha256 ?? null };
    lines.push(JSON.stringify(r));
  }
  return { lines, added, changed, unchanged, problems: [] };
}
export function historyOf(records: readonly MemoryRecord[], id: string): Array<{ version: number; status: MemoryStatus; content_sha256: string; run_date: string }> {
  return records.filter((r) => r.id === id).map((r) => ({ version: r.version, status: r.status, content_sha256: r.content_sha256, run_date: r.provenance.run_date }));
}

// ------------------------------------------------------------------------------------------------ retrieval
export interface Case { id: string; entry: string; class: string; code_sha256: string; behaviour: string[]; words: string[] }
export type Neighbour = { entry: string; class: string; similarity: number };
/** near-duplicate code: the same bytes, or nearly the same words (Jaccard >= NEAR_DUPLICATE_WORDS); such a case is the same case, not a memory of another */
export const NEAR_DUPLICATE_WORDS = 0.8;
export const nearDuplicate = (a: Case, b: Case): boolean => a.code_sha256 === b.code_sha256 || jaccard(a.words, b.words) >= NEAR_DUPLICATE_WORDS;
export const candidatesFor = (query: Case, pool: readonly Case[], dedup: boolean): Case[] => pool.filter((c) => c.entry !== query.entry && (dedup ? !nearDuplicate(query, c) : c.code_sha256 !== query.code_sha256));
/** the k most similar OTHER cases; identical code is never returned, and with `dedup` no near-duplicate either */
export function retrieve(query: Case, pool: readonly Case[], k: number, key: "behaviour" | "words", dedup = true): Neighbour[] {
  return candidatesFor(query, pool, dedup)
    .map((c) => ({ entry: c.entry, class: c.class, similarity: jaccard(query[key], c[key]) }))
    .sort((a, b) => b.similarity - a.similarity || (a.entry < b.entry ? -1 : a.entry > b.entry ? 1 : 0)).slice(0, k);
}
/** expected precision of k neighbours drawn at random from the same pool (the class's share of the pool) */
export function randomPrecision(query: Case, pool: readonly Case[], dedup = true): number {
  const p = candidatesFor(query, pool, dedup); return p.length ? p.filter((c) => c.class === query.class).length / p.length : 0;
}
export interface RetrievalScore { queries: number; k: number; dedup: boolean; behaviour_precision: number; words_precision: number; random_precision: number; behaviour_hit1: number; words_hit1: number; by_class: Record<string, { queries: number; behaviour: number; words: number; random: number }> }
export function scoreRetrieval(queries: readonly Case[], pool: readonly Case[], k: number, dedup = true): RetrievalScore {
  let b = 0, w = 0, r = 0, b1 = 0, w1 = 0; const by: RetrievalScore["by_class"] = {};
  for (const q of queries) {
    const nb = retrieve(q, pool, k, "behaviour", dedup), nw = retrieve(q, pool, k, "words", dedup); const rp = randomPrecision(q, pool, dedup);
    const pb = nb.filter((n) => n.class === q.class).length / k, pw = nw.filter((n) => n.class === q.class).length / k;
    b += pb; w += pw; r += rp; b1 += nb[0]?.class === q.class ? 1 : 0; w1 += nw[0]?.class === q.class ? 1 : 0;
    const c = (by[q.class] ??= { queries: 0, behaviour: 0, words: 0, random: 0 }); c.queries++; c.behaviour += pb; c.words += pw; c.random += rp;
  }
  const n = queries.length || 1; const round = (x: number) => Math.round(x * 1000) / 1000;
  for (const c of Object.values(by)) { c.behaviour = round(c.behaviour / c.queries); c.words = round(c.words / c.queries); c.random = round(c.random / c.queries); }
  return { queries: queries.length, k, dedup, behaviour_precision: round(b / n), words_precision: round(w / n), random_precision: round(r / n), behaviour_hit1: round(b1 / n), words_hit1: round(w1 / n), by_class: Object.fromEntries(Object.entries(by).sort()) };
}
