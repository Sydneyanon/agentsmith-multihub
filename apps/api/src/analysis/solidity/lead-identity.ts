import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { analysisIdentity, evaluationRelation, generatorFamily, type EvaluationRelation } from "../../analysis-identity.js";
import { canonicalJson } from "../../research-state.js";
import type { SharedProtocolModel } from "./shared-model.js";

/**
 * C2: ONE identity for the same potential issue across engines and across snapshots of a repository.
 *
 * KEY SCHEME 2 (`agentsmith-lead-key/2`). The key is derived from SEMANTIC characteristics only:
 *
 *   repository · vulnerability class · contract · function · the MECHANISM ANCHOR
 *
 * The mechanism anchor is the root-cause statement the producer points at, described by what it IS, never by where it is:
 *  - `call:<kind>:<target expression>@<enclosing function>#<n>`: an external call the shared protocol model records at the cited statement
 *    (the kind and the target expression come from the model; n is the ordinal among the same call in the same function, in source order);
 *  - `stmt:<statement text, whitespace removed>@<enclosing function>#<n>`: any other statement (a state write, a selfdestruct, a
 *    tx.origin comparison), read from the SEALED source at the cited line.
 * A file path and a line number are only POINTERS used to look the statement up in the sealed snapshot. They are recorded beside the key
 * (`facts`) and are never part of it, so the key survives line shifts and a file move or rename. The one exception is stated in the anchor
 * itself: when a contract NAME is declared in more than one file of the snapshot, the declaring file is the only thing that tells the
 * contracts apart, so it enters the anchor as `contract_scope`; moving such a file breaks continuity and is reported as `uncertain`.
 *
 * The state variables a producer names as affected (`facts.written`) are recorded and compared, but are not hashed: two engines that
 * point at the same root-cause statement are the same issue even when one lists more affected variables than the other; if both name
 * variables and they have nothing in common, the leads are SPLIT and the relationship is `uncertain`.
 *
 * What the scheme refuses to do:
 *  - it never merges because the detector, the function or the category is the same: two issues of one class in one function have
 *    different mechanism anchors and are two investigations, with a recorded `related` relationship;
 *  - a lead whose producer named only a function (no statement) has an UNRESOLVED mechanism. It is never merged with anything; its
 *    relationship to other leads of the same class in the same function is `uncertain`, with the reason;
 *  - nothing is merged across key schemes. A record that carries a scheme-1 key (`{hypothesis_id, lead_key}`, no `scheme`) is read as
 *    scheme 1, verified with the scheme-1 derivation, grouped as it was recorded and labelled `legacy`; it is never re-derived as scheme 2.
 *
 * Every grouping decision (merged, kept separate, split, unresolved, legacy) is a recorded decision with the rule, the facts compared,
 * the snapshot and the model hash (`IdentityDecision`). Keys and anchors live in the producing step's output (`lead_keys`), decisions
 * in the dossier step's output: existing JSON, no table, no migration.
 *
 * Hypotheses are never merged, edited or deleted (0007 is append-only). An investigation only GROUPS them: each engine's claim keeps its
 * own row, generator, analysis family, evidence spans and evaluations; disagreement is a contradiction with BOTH sides kept; an evaluator
 * that shares a family with ANY contributing generator counts as same-family corroboration, never as independent confirmation.
 */
export const LEAD_KEY_SCHEMA_V1 = "agentsmith-lead-key/1";
export const LEAD_KEY_SCHEMA = "agentsmith-lead-key/2";
export const LEAD_IDENTITY_RESOLVER = "lead-identity-resolver/1";

// ------------------------------------------------------------------------------------------------------------ scheme 1 (legacy, read only)
export type LeadAnchorV1 = { repository: string; class: string; file: string; contract: string; function: string };
/** `withdraw(uint256)` and `withdraw` are the same anchor; a contract-level lead has the empty function. */
export const normaliseFunction = (fn: string): string => fn.trim().replace(/\(.*$/s, "").replace(/^.*\./, "");
export function normaliseAnchorV1(a: LeadAnchorV1): LeadAnchorV1 {
  return { repository: a.repository.trim().toLowerCase(), class: a.class.trim().toLowerCase(), file: a.file.trim().replace(/^\.\//, ""), contract: a.contract.trim().replace(/@.*$/, ""), function: normaliseFunction(a.function) };
}
/** The scheme-1 key: (repository, class, FILE, contract, function). Kept ONLY to verify records that carry it; nothing new is keyed with it. */
export function leadKeyV1(anchor: LeadAnchorV1): string {
  const a = normaliseAnchorV1(anchor);
  return createHash("sha256").update(canonicalJson([LEAD_KEY_SCHEMA_V1, a.repository, a.class, a.file, a.contract, a.function])).digest("hex");
}

// ------------------------------------------------------------------------------------------------------------ scheme 2
export type LeadAnchor = {
  repository: string; class: string; contract: string;
  /** "" unless the contract name is declared in more than one file of the snapshot; then the declaring file */
  contract_scope: string;
  function: string;
  mechanism_status: "resolved" | "unresolved";
  /** sorted mechanism tokens; empty exactly when the mechanism is unresolved */
  mechanism: string[];
};
/** Recorded beside the key, never hashed: where the producer pointed, what it named, and what the anchor was resolved against. */
export type LeadFacts = {
  file: string; line: number; mechanism_lines: number[]; written: string[]; unresolved_reason: string | null;
  resolved_against: { model_sha256: string | null; repository: string; commit_sha: string; manifest_sha256: string };
};
export type LeadKeyEntryV2 = { hypothesis_id: string; lead_key: string; scheme: typeof LEAD_KEY_SCHEMA; anchor: LeadAnchor; facts: LeadFacts };
export type LeadKeyEntryV1 = { hypothesis_id: string; lead_key: string };
export type LeadKeyEntry = LeadKeyEntryV2;
export type LeadIdentity = Omit<LeadKeyEntryV2, "hypothesis_id">;

export function leadKey(a: LeadAnchor): string {
  return createHash("sha256").update(canonicalJson([LEAD_KEY_SCHEMA, a.repository, a.class, a.contract_scope, a.contract, a.function, a.mechanism_status, [...a.mechanism].sort()])).digest("hex");
}

/** What a producer says about one lead: its class and function, and POINTERS (file, lines) to the statements it names as the root cause. */
export type LeadLocator = {
  class: string; contract: string; function: string; file: string; line: number;
  /** lines of the root-cause statements in `file`; empty when the producer named only the function */
  mechanismLines: readonly number[];
  /** state variables the producer names as affected */
  written: readonly string[];
};

const stripComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/.*$/gm, "");
const DECL = /^\s*(?:function\s+([A-Za-z_$][\w$]*)|(constructor|fallback|receive)\b|modifier\s+([A-Za-z_$][\w$]*))/;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The sealed sources and the shared model's call facts, indexed for looking a statement up by a pointer. Text only: nothing is parsed
 * again and nothing is executed, so the API can derive keys itself for any producer (option D) at the cost of a few string scans.
 */
export class LeadSourceIndex {
  private readonly lines = new Map<string, string[]>();
  private readonly declared = new Map<string, string[]>();
  private readonly calls = new Map<string, Array<{ line: number; kind: string; target: string }>>();
  constructor(sources: ReadonlyArray<{ path: string; text: string }>, model: SharedProtocolModel | null, readonly resolvedAgainst: LeadFacts["resolved_against"]) {
    for (const s of sources) {
      const clean = stripComments(s.text); this.lines.set(s.path, clean.split("\n"));
      for (const m of clean.matchAll(/\b(?:contract|library|interface)\s+([A-Za-z_$][\w$]*)/g)) { const l = this.declared.get(m[1]!) ?? this.declared.set(m[1]!, []).get(m[1]!)!; if (!l.includes(s.path)) l.push(s.path); }
    }
    const ext = model?.sections.external_dependencies;
    if (ext?.status === "computed") {
      const seen = new Set<string>();
      for (const c of ext.external_calls) {
        const at = c.at[0]; if (!at) continue;
        const k = `${at.file}\u0000${at.line_start}\u0000${c.kind}\u0000${c.target}`; if (seen.has(k)) continue; seen.add(k); // one call site, however many deployed contexts reach it
        (this.calls.get(at.file) ?? this.calls.set(at.file, []).get(at.file)!).push({ line: at.line_start, kind: c.kind, target: c.target.replace(/\s+/g, "") });
      }
      for (const l of this.calls.values()) l.sort((a, b) => a.line - b.line || cmp(a.kind, b.kind) || cmp(a.target, b.target));
    }
  }
  declaringFiles(contract: string): string[] { return [...(this.declared.get(contract) ?? [])].sort(); }
  /** The statement that holds `line`: from the line after the previous `;`, `{` or `}` to the line that ends it. */
  statementAt(file: string, line: number): { start: number; end: number; text: string } | null {
    const ls = this.lines.get(file); if (!ls || !Number.isInteger(line) || line < 1 || line > ls.length || !ls[line - 1]!.trim()) return null;
    const closes = (s: string) => /[;{}]\s*$/.test(s);
    let start = line; while (start > 1 && line - start < 40) { const prev = ls[start - 2]!; if (!prev.trim() || closes(prev) || DECL.test(prev)) break; start -= 1; }
    let end = line; while (end < ls.length && end - line < 40 && !closes(ls[end - 1]!)) { if (!ls[end]!.trim()) break; end += 1; }
    return { start, end, text: ls.slice(start - 1, end).join("").replace(/\s+/g, "").slice(0, 300) };
  }
  /** The function, constructor or modifier declaration that encloses `line` (by text), and the lines up to the next declaration. */
  enclosing(file: string, line: number): { name: string; start: number; end: number } {
    const ls = this.lines.get(file) ?? [];
    let start = 1; let name = "";
    for (let i = Math.min(line, ls.length); i >= 1; i--) { const m = DECL.exec(ls[i - 1]!); if (m) { start = i; name = m[1] ?? m[2] ?? `modifier ${m[3]}`; break; } }
    let end = ls.length; for (let i = line + 1; i <= ls.length; i++) if (DECL.test(ls[i - 1]!)) { end = i - 1; break; }
    return { name, start, end };
  }
  /** The mechanism tokens of the statement at a pointer; empty when the pointer names no statement of the sealed source. */
  tokensAt(file: string, line: number): string[] {
    const st = this.statementAt(file, line); if (!st) return [];
    const fn = this.enclosing(file, st.start);
    const inFn = (this.calls.get(file) ?? []).filter((c) => c.line >= fn.start && c.line <= fn.end);
    const here = inFn.filter((c) => c.line >= st.start && c.line <= st.end);
    if (here.length) return here.map((c) => `call:${c.kind}:${c.target}@${fn.name}#${inFn.filter((x) => x.kind === c.kind && x.target === c.target && x.line < c.line).length}`);
    let n = 0;
    for (let l = fn.start; l < st.start; l++) { const o = this.statementAt(file, l); if (o && o.start === l && o.text === st.text) n += 1; }
    return [`stmt:${st.text}@${fn.name}#${n}`];
  }
}

/** The identity of one lead under scheme 2: its anchor, its key and the recorded facts. Pure. */
export function identifyLead(ix: LeadSourceIndex, l: LeadLocator): LeadIdentity {
  const rawContract = l.contract.trim(); const contract = rawContract.replace(/@.*$/, "");
  const declared = ix.declaringFiles(contract);
  const file = l.file.trim().replace(/^\.\//, "");
  let contract_scope = ""; let unresolved: string | null = null;
  if (declared.length > 1) {
    const named = /@(.+)$/.exec(rawContract)?.[1];
    if (named && declared.includes(named)) contract_scope = named;
    else if (declared.includes(file)) contract_scope = file;
    else { contract_scope = "ambiguous"; unresolved = `the contract name ${contract} is declared in ${declared.length} files (${declared.slice(0, 4).join(", ")}) and the lead does not say which one it means`; }
  }
  const lines = [...new Set(l.mechanismLines.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b).slice(0, 50);
  const tokens = new Set<string>();
  if (!unresolved) {
    if (!lines.length) unresolved = "the producer named a function, not a statement: no mechanism anchor is recorded for this lead";
    else {
      for (const n of lines) for (const t of ix.tokensAt(file, n)) tokens.add(t);
      if (!tokens.size) unresolved = `the cited line(s) ${lines.slice(0, 5).join(", ")} of ${file} hold no statement of the sealed snapshot`;
    }
  }
  const anchor: LeadAnchor = { repository: ix.resolvedAgainst.repository.trim().toLowerCase(), class: l.class.trim().toLowerCase(), contract, contract_scope, function: normaliseFunction(l.function),
    mechanism_status: unresolved ? "unresolved" : "resolved", mechanism: unresolved ? [] : [...tokens].sort() };
  return { lead_key: leadKey(anchor), scheme: LEAD_KEY_SCHEMA, anchor,
    facts: { file, line: l.line, mechanism_lines: lines, written: [...new Set(l.written.map((w) => w.trim()).filter(Boolean))].sort().slice(0, 50), unresolved_reason: unresolved, resolved_against: ix.resolvedAgainst } };
}
const byKeyThenId = (a: LeadKeyEntryV2, b: LeadKeyEntryV2) => cmp(a.lead_key, b.lead_key) || cmp(a.hypothesis_id, b.hypothesis_id);
/** How a producing step records its lead keys: one entry per hypothesis, ordered by key (so the record does not depend on the order of ids). */
export const leadKeysOf = (ix: LeadSourceIndex, leads: ReadonlyArray<LeadLocator & { id: string }>): LeadKeyEntryV2[] =>
  leads.map((l) => ({ hypothesis_id: l.id, ...identifyLead(ix, l) })).sort(byKeyThenId);
export const sortLeadKeys = (entries: LeadKeyEntryV2[]): LeadKeyEntryV2[] => [...entries].sort(byKeyThenId);

// ------------------------------------------------------------------------------------------------------------ resolution (pure)
export type IdentityRelationship = "same_issue" | "related" | "uncertain";
export type IdentityRule =
  | "same_mechanism_anchor" | "same_statement_disjoint_state" | "same_function_same_class_different_mechanism" | "same_statement_different_class"
  | "overlapping_mechanism" | "mechanism_not_recorded" | "legacy_key_scheme_1" | "no_key_recorded" | "unknown_key_scheme";
export type IdentityDecision = {
  decision: "merged" | "kept_separate" | "split" | "unresolved" | "legacy" | "unkeyed";
  relationship: IdentityRelationship | null;
  rule: IdentityRule; reason: string;
  /** the investigations and hypotheses the decision is about */
  investigations: string[]; hypothesis_ids: string[];
  /** exactly what was compared */
  facts: Record<string, unknown>;
  provenance: { resolver: typeof LEAD_IDENTITY_RESOLVER; key_scheme: string; snapshot_id: string; repository: string; commit_sha: string; model_sha256: string | null };
};
export type IdentityRecord = { hypothesis_id: string; generator: string } & (
  | { scheme: typeof LEAD_KEY_SCHEMA; lead_key: string; anchor: LeadAnchor; facts: LeadFacts }
  | { scheme: typeof LEAD_KEY_SCHEMA_V1; lead_key: string; anchor_v1: LeadAnchorV1 | null }
  | { scheme: "unknown"; lead_key: string; named: string }
  | { scheme: "none" });
export type ResolvedGroup = {
  investigation_id: string; lead_key: string; key_scheme: string; members: string[];
  status: "resolved" | "unresolved" | "legacy" | "unkeyed";
  anchor: LeadAnchor | null; anchor_v1: LeadAnchorV1 | null; facts: LeadFacts[];
};
export type ResolvedRelationship = { a: string; b: string; relationship: IdentityRelationship; rule: IdentityRule; reason: string };
export type IdentityResolution = { groups: ResolvedGroup[]; relationships: ResolvedRelationship[]; decisions: IdentityDecision[]; relationships_not_listed: number };
const MAX_RELATIONSHIPS = 2000;

/**
 * Groups the leads of ONE snapshot into investigations and relates the investigations to each other. Pure: the same records give the
 * same result. Nothing is merged unless the keys are equal under scheme 2 with a resolved mechanism and compatible affected state.
 */
export function resolveIdentities(records: readonly IdentityRecord[], snapshot: { snapshot_id: string; repository: string; commit_sha: string }): IdentityResolution {
  const groups: ResolvedGroup[] = []; const decisions: IdentityDecision[] = []; const relationships: ResolvedRelationship[] = [];
  const prov = (scheme: string, model: string | null): IdentityDecision["provenance"] => ({ resolver: LEAD_IDENTITY_RESOLVER, key_scheme: scheme, ...snapshot, model_sha256: model });
  const sorted = [...records].sort((a, b) => cmp(a.generator, b.generator) || cmp(a.hypothesis_id, b.hypothesis_id));

  for (const r of sorted) {
    if (r.scheme === "none") {
      groups.push({ investigation_id: `unkeyed:${r.hypothesis_id}`, lead_key: `unkeyed:${r.hypothesis_id}`, key_scheme: "none", members: [r.hypothesis_id], status: "unkeyed", anchor: null, anchor_v1: null, facts: [] });
      decisions.push({ decision: "unkeyed", relationship: null, rule: "no_key_recorded", reason: "the producing step recorded no lead key for this hypothesis, so it is not grouped with any other and no relationship is claimed", investigations: [`unkeyed:${r.hypothesis_id}`], hypothesis_ids: [r.hypothesis_id], facts: { generator: r.generator }, provenance: prov("none", null) });
    } else if (r.scheme === "unknown") {
      const id = `unknown-scheme:${r.hypothesis_id}`;
      groups.push({ investigation_id: id, lead_key: r.lead_key, key_scheme: r.named, members: [r.hypothesis_id], status: "unkeyed", anchor: null, anchor_v1: null, facts: [] });
      decisions.push({ decision: "unkeyed", relationship: null, rule: "unknown_key_scheme", reason: `the recorded key names scheme ${r.named}, which this resolver does not know; it is not interpreted and not grouped`, investigations: [id], hypothesis_ids: [r.hypothesis_id], facts: { generator: r.generator, lead_key: r.lead_key }, provenance: prov(r.named, null) });
    }
  }
  // scheme 1: grouped exactly as recorded, labelled legacy; never compared with scheme 2
  const v1 = new Map<string, Array<Extract<IdentityRecord, { scheme: typeof LEAD_KEY_SCHEMA_V1 }>>>();
  for (const r of sorted) if (r.scheme === LEAD_KEY_SCHEMA_V1) (v1.get(r.lead_key) ?? v1.set(r.lead_key, []).get(r.lead_key)!).push(r);
  for (const [key, ms] of [...v1.entries()].sort(([a], [b]) => cmp(a, b))) {
    const id = `v1:${key}`;
    groups.push({ investigation_id: id, lead_key: key, key_scheme: LEAD_KEY_SCHEMA_V1, members: ms.map((m) => m.hypothesis_id), status: "legacy", anchor: null, anchor_v1: ms.find((m) => m.anchor_v1)?.anchor_v1 ?? null, facts: [] });
    decisions.push({ decision: "legacy", relationship: ms.length > 1 ? "uncertain" : null, rule: "legacy_key_scheme_1",
      reason: `recorded under key scheme 1 (repository, class, file, contract, function), which cannot tell two issues of one class in one function apart and breaks when a file moves. The grouping is shown as it was recorded${ms.length > 1 ? "; whether its members are the same issue is NOT established" : ""}. It is not re-derived under scheme 2 and is not compared with scheme-2 keys.`,
      investigations: [id], hypothesis_ids: ms.map((m) => m.hypothesis_id), facts: { anchor: ms.find((m) => m.anchor_v1)?.anchor_v1 ?? null, generators: [...new Set(ms.map((m) => m.generator))].sort() }, provenance: prov(LEAD_KEY_SCHEMA_V1, null) });
  }
  // scheme 2
  type V2 = Extract<IdentityRecord, { scheme: typeof LEAD_KEY_SCHEMA }>;
  const v2 = sorted.filter((r): r is V2 => r.scheme === LEAD_KEY_SCHEMA);
  const model = (r: V2) => r.facts.resolved_against.model_sha256;
  for (const r of v2.filter((x) => x.anchor.mechanism_status === "unresolved")) {
    const id = `${r.lead_key}:unresolved:${r.hypothesis_id}`;
    groups.push({ investigation_id: id, lead_key: r.lead_key, key_scheme: LEAD_KEY_SCHEMA, members: [r.hypothesis_id], status: "unresolved", anchor: r.anchor, anchor_v1: null, facts: [r.facts] });
    decisions.push({ decision: "unresolved", relationship: null, rule: "mechanism_not_recorded", reason: `no mechanism anchor could be established (${r.facts.unresolved_reason ?? "not recorded"}); the lead is its own investigation and is never merged`, investigations: [id], hypothesis_ids: [r.hypothesis_id],
      facts: { generator: r.generator, class: r.anchor.class, contract: r.anchor.contract, function: r.anchor.function, pointer: `${r.facts.file}:${r.facts.line}` }, provenance: prov(LEAD_KEY_SCHEMA, model(r)) });
  }
  const byKey = new Map<string, V2[]>();
  for (const r of v2) if (r.anchor.mechanism_status === "resolved") (byKey.get(r.lead_key) ?? byKey.set(r.lead_key, []).get(r.lead_key)!).push(r);
  for (const [key, ms] of [...byKey.entries()].sort(([a], [b]) => cmp(a, b))) {
    // affected state: members are compatible when one names none, or they share at least one variable
    const comp: V2[][] = [];
    for (const m of ms) {
      const fits = comp.filter((c) => c.some((x) => !x.facts.written.length || !m.facts.written.length || x.facts.written.some((w) => m.facts.written.includes(w))));
      if (!fits.length) comp.push([m]);
      else { fits[0]!.push(m); for (const other of fits.slice(1)) { fits[0]!.push(...other); comp.splice(comp.indexOf(other), 1); } }
    }
    const ids = comp.map((_, i) => (i === 0 ? key : `${key}:split:${i}`));
    comp.forEach((c, i) => {
      groups.push({ investigation_id: ids[i]!, lead_key: key, key_scheme: LEAD_KEY_SCHEMA, members: c.map((m) => m.hypothesis_id), status: "resolved", anchor: c[0]!.anchor, anchor_v1: null, facts: c.map((m) => m.facts) });
      if (c.length > 1) decisions.push({ decision: "merged", relationship: "same_issue", rule: "same_mechanism_anchor",
        reason: "the leads have the same class, contract and function and point at the same root-cause statement (equal mechanism anchor); their affected state is compatible. They are ONE investigation; each hypothesis and its evidence stays separate.",
        investigations: [ids[i]!], hypothesis_ids: c.map((m) => m.hypothesis_id),
        facts: { mechanism: c[0]!.anchor.mechanism, class: c[0]!.anchor.class, contract: c[0]!.anchor.contract, function: c[0]!.anchor.function, members: c.map((m) => ({ hypothesis_id: m.hypothesis_id, generator: m.generator, pointer: `${m.facts.file}:${m.facts.line}`, written: m.facts.written })) },
        provenance: prov(LEAD_KEY_SCHEMA, model(c[0]!)) });
    });
    for (let i = 1; i < comp.length; i++) {
      const reason = "the leads point at the same root-cause statement, but the producers name affected state variables with nothing in common. Whether they are one issue is not established, so they are kept as separate investigations.";
      relationships.push({ a: ids[0]!, b: ids[i]!, relationship: "uncertain", rule: "same_statement_disjoint_state", reason });
      decisions.push({ decision: "split", relationship: "uncertain", rule: "same_statement_disjoint_state", reason, investigations: [ids[0]!, ids[i]!], hypothesis_ids: [...comp[0]!, ...comp[i]!].map((m) => m.hypothesis_id),
        facts: { mechanism: comp[0]![0]!.anchor.mechanism, written_a: [...new Set(comp[0]!.flatMap((m) => m.facts.written))].sort(), written_b: [...new Set(comp[i]!.flatMap((m) => m.facts.written))].sort() }, provenance: prov(LEAD_KEY_SCHEMA, model(comp[0]![0]!)) });
    }
  }
  // relationships between scheme-2 investigations that live in the same function
  const g2 = groups.filter((g) => g.key_scheme === LEAD_KEY_SCHEMA && g.anchor);
  const locus = (a: LeadAnchor) => `${a.contract_scope}\u0000${a.contract}\u0000${a.function}`;
  const byLocus = new Map<string, ResolvedGroup[]>();
  for (const g of g2) (byLocus.get(locus(g.anchor!)) ?? byLocus.set(locus(g.anchor!), []).get(locus(g.anchor!))!).push(g);
  let notListed = 0;
  for (const gs of byLocus.values()) for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const a = gs[i]!; const b = gs[j]!; if (a.lead_key === b.lead_key && a.status === "resolved" && b.status === "resolved") continue; // a split, already recorded
    const A = a.anchor!; const B = b.anchor!; const sameClass = A.class === B.class;
    const shared = A.mechanism.filter((t) => B.mechanism.includes(t));
    let rel: Pick<ResolvedRelationship, "relationship" | "rule" | "reason"> | null = null;
    if (a.status === "unresolved" || b.status === "unresolved") {
      if (sameClass) rel = { relationship: "uncertain", rule: "mechanism_not_recorded", reason: `both are ${A.class} leads in ${A.contract}.${A.function || "(contract level)"}, but ${a.status === "unresolved" && b.status === "unresolved" ? "neither has" : "one has no"} mechanism anchor. The same function and class are not enough to call them one issue, so they stay separate.` };
    } else if (sameClass && shared.length) rel = { relationship: "uncertain", rule: "overlapping_mechanism", reason: `both are ${A.class} leads in ${A.contract}.${A.function} and they share ${shared.length} root-cause statement(s) but not all (${A.mechanism.length} against ${B.mechanism.length}). They may be one issue described at different granularity; that is not established, so they stay separate.` };
    else if (sameClass) rel = { relationship: "related", rule: "same_function_same_class_different_mechanism", reason: `both are ${A.class} leads in ${A.contract}.${A.function}, with different root-cause statements. They are distinct issues in the same function, not one.` };
    else if (shared.length) rel = { relationship: "related", rule: "same_statement_different_class", reason: `a ${A.class} lead and a ${B.class} lead point at the same statement of ${A.contract}.${A.function}. Different classes are different claims about it; they are related, not merged.` };
    if (!rel) continue;
    if (relationships.length >= MAX_RELATIONSHIPS) { notListed += 1; continue; }
    relationships.push({ a: a.investigation_id, b: b.investigation_id, ...rel });
    decisions.push({ decision: "kept_separate", relationship: rel.relationship, rule: rel.rule, reason: rel.reason, investigations: [a.investigation_id, b.investigation_id], hypothesis_ids: [...a.members, ...b.members],
      facts: { class_a: A.class, class_b: B.class, contract: A.contract, function: A.function, mechanism_a: A.mechanism, mechanism_b: B.mechanism, shared_statements: shared }, provenance: prov(LEAD_KEY_SCHEMA, a.facts[0]?.resolved_against.model_sha256 ?? null) });
  }
  groups.sort((x, y) => cmp(x.investigation_id, y.investigation_id));
  return { groups, relationships, decisions, relationships_not_listed: notListed };
}

// ------------------------------------------------------------------------------------------------------------ across snapshots (pure)
export type SnapshotKeys = {
  snapshot_id: string; commit_sha: string; created_at: string;
  /** the producing steps of the snapshot's run that recorded scheme-2 keys (a step that found nothing still records the scheme) */
  scheme2_steps: string[];
  scheme2: Array<{ lead_key: string; anchor: LeadAnchor; file: string; step_key: string }>; scheme1_keys: number;
};
export type Continuity = {
  lead_key: string;
  status: "first_seen" | "continuing" | "reappeared";
  first_seen: { snapshot_id: string; commit_sha: string };
  seen_in: Array<{ snapshot_id: string; commit_sha: string; file: string }>;
  /** snapshots recorded between two occurrences in which the key is absent */
  absent_in: Array<{ snapshot_id: string; commit_sha: string }>;
  /** the pointer moved to another file while the key stayed the same */
  moved_from: string | null;
  /** when the key is new: leads of the previous snapshot in the same function and class that are gone now. NOT merged; `uncertain`. */
  possibly_changed_from: Array<{ lead_key: string; relationship: "uncertain"; rule: "same_function_and_class_changed_mechanism" | "same_mechanism_other_contract_scope"; reason: string; removed_tokens: string[]; added_tokens: string[] }>;
};
export type ContinuityReport = {
  snapshot_id: string; ordering: string; snapshots_compared: number; legacy_snapshots_not_comparable: number;
  leads: Continuity[];
  /** keys of the previous comparable snapshot that are absent from this one */
  disappeared: Array<{ lead_key: string; anchor: LeadAnchor; last_seen: { snapshot_id: string; commit_sha: string };
    /** false when the engine that reported it then did not run on this snapshot: its absence then says nothing about the issue */ producing_step_ran_now: boolean; note: string }>;
};
/**
 * Continuity of a snapshot's leads against the EARLIER recorded snapshots of the same repository (earlier = recorded earlier; commit
 * ancestry is not known here and is not claimed). Only scheme-2 keys are compared; a snapshot that carries only scheme-1 keys is counted
 * as not comparable, never reinterpreted. A lead that changed is NOT continued: it is a new key, with the candidates it may have come from.
 */
export function continuityOf(history: readonly SnapshotKeys[], currentSnapshotId: string): ContinuityReport | null {
  const ordered = [...history].sort((a, b) => cmp(a.created_at, b.created_at) || cmp(a.snapshot_id, b.snapshot_id));
  const at = ordered.findIndex((s) => s.snapshot_id === currentSnapshotId); if (at < 0) return null;
  const cur = ordered[at]!; const earlier = ordered.slice(0, at);
  const comparable = earlier.filter((s) => s.scheme2_steps.length > 0);
  const prev = comparable.at(-1) ?? null;
  const ref = (s: SnapshotKeys) => ({ snapshot_id: s.snapshot_id, commit_sha: s.commit_sha });
  const curKeys = new Set(cur.scheme2.map((k) => k.lead_key));
  const leads: Continuity[] = [];
  const seenKeys = new Set<string>();
  for (const k of [...cur.scheme2].sort((a, b) => cmp(a.lead_key, b.lead_key))) {
    if (seenKeys.has(k.lead_key)) continue; seenKeys.add(k.lead_key);
    const occ = comparable.filter((s) => s.scheme2.some((x) => x.lead_key === k.lead_key));
    const first = occ[0] ?? cur;
    const afterFirst = occ.length ? comparable.slice(comparable.indexOf(occ[0]!)) : [];
    const absent = afterFirst.filter((s) => !s.scheme2.some((x) => x.lead_key === k.lead_key));
    const status: Continuity["status"] = !occ.length ? "first_seen" : prev && prev.scheme2.some((x) => x.lead_key === k.lead_key) ? "continuing" : "reappeared";
    const lastFile = occ.length ? occ.at(-1)!.scheme2.find((x) => x.lead_key === k.lead_key)!.file : null;
    const candidates: Continuity["possibly_changed_from"] = [];
    if (status === "first_seen" && prev) for (const p of prev.scheme2) {
      if (curKeys.has(p.lead_key) || p.anchor.class !== k.anchor.class || p.anchor.contract !== k.anchor.contract || p.anchor.function !== k.anchor.function) continue;
      const removed = p.anchor.mechanism.filter((t) => !k.anchor.mechanism.includes(t)); const added = k.anchor.mechanism.filter((t) => !p.anchor.mechanism.includes(t));
      const scopeOnly = !removed.length && !added.length && p.anchor.contract_scope !== k.anchor.contract_scope;
      candidates.push({ lead_key: p.lead_key, relationship: "uncertain", rule: scopeOnly ? "same_mechanism_other_contract_scope" : "same_function_and_class_changed_mechanism",
        reason: scopeOnly ? `the same class, contract name, function and mechanism, but the contract name is declared in more than one file and the declaring file differs (${p.anchor.contract_scope || "unique"} then, ${k.anchor.contract_scope || "unique"} now): a move cannot be told from another contract of the same name`
          : `a ${k.anchor.class} lead in ${k.anchor.contract}.${k.anchor.function} existed in the previous snapshot with a different mechanism anchor and is gone now. It may be the same issue after a code change, or another issue; that is not established, so the two are not joined.`,
        removed_tokens: removed, added_tokens: added });
    }
    leads.push({ lead_key: k.lead_key, status, first_seen: ref(first), seen_in: occ.map((s) => ({ ...ref(s), file: s.scheme2.find((x) => x.lead_key === k.lead_key)!.file })), absent_in: absent.map(ref),
      moved_from: lastFile !== null && lastFile !== k.file ? lastFile : null, possibly_changed_from: candidates });
  }
  const gone = new Map<string, ContinuityReport["disappeared"][number]>();
  if (prev) for (const p of prev.scheme2) if (!curKeys.has(p.lead_key) && !gone.has(p.lead_key)) { const ran = cur.scheme2_steps.includes(p.step_key); gone.set(p.lead_key, { lead_key: p.lead_key, anchor: p.anchor, last_seen: ref(prev), producing_step_ran_now: ran,
    note: ran ? `not reported on this snapshot by ${p.step_key}, which reported it before. That is NOT evidence that the issue is fixed.` : `${p.step_key}, which reported it before, did not record leads on this snapshot: its absence says nothing about the issue.` }); }
  return { snapshot_id: cur.snapshot_id, ordering: "snapshots of the same repository in the order they were recorded (created_at); commit ancestry is not known and not claimed",
    snapshots_compared: comparable.length, legacy_snapshots_not_comparable: earlier.length - comparable.length, leads, disappeared: [...gone.values()].sort((a, b) => cmp(a.lead_key, b.lead_key)) };
}

// ------------------------------------------------------------------------------------------------------------ investigations (stored records)
export type Stance = "asserts" | "supports" | "weakens" | "contradicts" | "inconclusive";
export type InvestigationEvaluation = { evaluation_id: string; evaluator: string; analysis_family: string | null; method: string | null; outcome: string; rationale: string;
  /** relation to the generator of the hypothesis it evaluates (the existing 0016 rule, unchanged) */
  relation: EvaluationRelation;
  /** relation to the WHOLE investigation: same-family when it shares a family with any contributing generator */
  relation_to_investigation: EvaluationRelation };
export type Contribution = {
  hypothesis_id: string; generator: string; generator_kind: string; analysis_family: string | null; method: string | null; produced_by_step: string | null;
  claim: string; evidence: Array<{ path: string; lines: string; role: string }>; evaluations: InvestigationEvaluation[];
};
export type Contradiction = {
  kind: "refuted_by_another_engine" | "weakened_by_another_engine" | "evaluators_disagree";
  for: { engine: string; analysis_family: string | null; stance: Stance; hypothesis_id: string };
  against: { engine: string; analysis_family: string | null; stance: Stance; hypothesis_id: string; evaluation_id: string };
  /** whether the two sides read the code through different analysis families (a disagreement inside one family is weaker information) */
  families: "cross-family" | "same-family" | "unknown-family";
  note: string;
};
const familyRelation = (a: string | null, b: string | null): Contradiction["families"] => (a === null || b === null ? "unknown-family" : a === b ? "same-family" : "cross-family");
export type Investigation = {
  /** unique within the snapshot; equal to the lead key unless the key group was split or the mechanism is unresolved */
  investigation_id: string;
  lead_key: string; key_scheme: string;
  /** false only when no key (or a key of an unknown scheme) is recorded for the hypothesis */
  keyed: boolean;
  /** class, contract and function of the lead; `file` is the producer's POINTER (scheme 2: not part of the identity) */
  anchor: { repository: string; class: string; file: string | null; contract: string; function: string } | null;
  identity: {
    status: ResolvedGroup["status"]; contract_scope: string; mechanism: string[];
    /** where each contributing producer pointed, and the affected state it named (recorded, not hashed) */
    pointers: Array<{ file: string; line: number; written: string[] }>;
    unresolved_reasons: string[]; model_sha256: string | null;
  };
  /** other investigations of the snapshot this one is RELATED to or possibly the same as; never merged */
  relationships: Array<{ with: string; relationship: IdentityRelationship; rule: IdentityRule; reason: string }>;
  /** the identity-resolution decisions this investigation is a subject of */
  decisions: IdentityDecision[];
  contributions: Contribution[];
  generators: string[]; generator_families: string[];
  /** two or more generators of DIFFERENT known families reported this lead on their own: independent generation, not validation */
  independent_generation: boolean;
  corroboration: { same_family: number; cross_family: number; unknown_family: number };
  contradictions: Contradiction[];
  assessment: "contradicted" | "weakened" | "supported_cross_family" | "corroborated_same_family" | "supported_unknown_family" | "open";
  note: string;
};

type Recorded = { step_key: string; entry: Record<string, unknown>; locus: { class: string; contract: string; function: string; file: string } | null };
const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const isStrs = (v: unknown, n: number, max: number): v is string[] => Array.isArray(v) && v.length <= n && v.every((x) => isStr(x, max));
/** A scheme-2 anchor and its facts as recorded, or null when the entry does not have their shape (then the record is refused). */
function parseV2(e: Record<string, unknown>): { anchor: LeadAnchor; facts: LeadFacts } | null {
  const a = e["anchor"] as Record<string, unknown> | undefined; const f = e["facts"] as Record<string, unknown> | undefined; const r = f?.["resolved_against"] as Record<string, unknown> | undefined;
  if (!a || !f || !r) return null;
  if (!isStr(a["repository"], 300) || !isStr(a["class"], 100) || !isStr(a["contract"], 300) || !isStr(a["contract_scope"], 1100) || !isStr(a["function"], 300) || (a["mechanism_status"] !== "resolved" && a["mechanism_status"] !== "unresolved") || !isStrs(a["mechanism"], 400, 800)) return null;
  if (!isStr(f["file"], 1100) || typeof f["line"] !== "number" || !Array.isArray(f["mechanism_lines"]) || !f["mechanism_lines"].every((n) => typeof n === "number") || !isStrs(f["written"], 60, 300) || !(f["unresolved_reason"] === null || isStr(f["unresolved_reason"], 2000))) return null;
  if (!(r["model_sha256"] === null || isStr(r["model_sha256"], 64)) || !isStr(r["repository"], 300) || !isStr(r["commit_sha"], 64) || !isStr(r["manifest_sha256"], 64)) return null;
  return { anchor: { repository: a["repository"], class: a["class"], contract: a["contract"], contract_scope: a["contract_scope"], function: a["function"], mechanism_status: a["mechanism_status"], mechanism: a["mechanism"] },
    facts: { file: f["file"], line: f["line"], mechanism_lines: f["mechanism_lines"] as number[], written: f["written"], unresolved_reason: f["unresolved_reason"] as string | null,
      resolved_against: { model_sha256: r["model_sha256"] as string | null, repository: r["repository"], commit_sha: r["commit_sha"], manifest_sha256: r["manifest_sha256"] } } };
}

/** The lead-key entries the producing steps of a run recorded (analysis: the specialists' leads; slither_scan: Slither's), with each lead's structured record. */
async function recordedLeadKeys(db: Pick<Pool, "query">, runId: string): Promise<Map<string, Recorded>> {
  const rows = (await db.query<{ step_key: string; output: { lead_keys?: unknown; leads?: unknown; finding_payloads?: Record<string, unknown> } | null }>(
    "SELECT step_key, output FROM workflow_steps WHERE workflow_run_id = $1 AND status = 'succeeded' AND output ? 'lead_keys' ORDER BY sequence", [runId])).rows;
  const out = new Map<string, Recorded>();
  for (const r of rows) {
    const entries = new Map<string, Record<string, unknown>>();
    for (const e of Array.isArray(r.output?.lead_keys) ? (r.output.lead_keys as Array<Record<string, unknown>>) : []) if (e && typeof e["hypothesis_id"] === "string" && typeof e["lead_key"] === "string" && /^[0-9a-f]{64}$/.test(e["lead_key"])) entries.set(e["hypothesis_id"], e);
    // the structured record behind each key: Slither's lead list, or the specialists' stored finding payloads
    const locus = new Map<string, Recorded["locus"]>();
    const loc = (p: { class?: unknown; contract?: unknown; function?: unknown; file?: unknown }): Recorded["locus"] => ({ class: String(p.class ?? ""), contract: String(p.contract ?? ""), function: String(p.function ?? ""), file: String(p.file ?? "") });
    if (Array.isArray(r.output?.leads)) for (const l of r.output.leads as Array<{ hypothesisId?: string; class?: unknown; contract?: unknown; function?: unknown; file?: unknown }>) if (typeof l.hypothesisId === "string" && entries.has(l.hypothesisId)) locus.set(l.hypothesisId, loc(l));
    const payloads = Object.entries(r.output?.finding_payloads ?? {}).filter(([id, sha]) => entries.has(id) && typeof sha === "string") as Array<[string, string]>;
    if (payloads.length) {
      const blobs = new Map((await db.query<{ content_sha256: string; content: Buffer }>("SELECT content_sha256, content FROM research_blobs WHERE content_sha256 = ANY($1::text[])", [[...new Set(payloads.map(([, s]) => s))]])).rows.map((b) => [b.content_sha256, b.content]));
      for (const [id, sha] of payloads) {
        const b = blobs.get(sha); if (!b) continue;
        try { locus.set(id, loc(JSON.parse(b.toString("utf8")) as Record<string, unknown>)); } catch { /* an unreadable payload leaves the key without a structured record; the key itself is still recorded */ }
      }
    }
    for (const [id, entry] of entries) out.set(id, { step_key: r.step_key, entry, locus: locus.get(id) ?? null });
  }
  return out;
}

/** One recorded entry as an identity record, VERIFIED: a key that is not the key of its recorded anchor is an integrity error, never repaired. */
function identityRecord(h: { id: string; generator: string }, rec: Recorded | undefined, repository: string): IdentityRecord {
  if (!rec) return { hypothesis_id: h.id, generator: h.generator, scheme: "none" };
  const e = rec.entry; const key = String(e["lead_key"]);
  const refuse = (why: string): never => { throw new Error(`lead identity refused: the ${rec.step_key} step recorded lead key ${key} for hypothesis ${h.id}, ${why}`); };
  if (e["scheme"] === undefined) {
    // scheme 1: `{hypothesis_id, lead_key}` only. Read as scheme 1, verified with the scheme-1 derivation, never re-derived as scheme 2.
    const a1 = rec.locus ? normaliseAnchorV1({ repository, ...rec.locus }) : null;
    if (a1 && leadKeyV1(a1) !== key) refuse("which is not the key of its recorded anchor");
    return { hypothesis_id: h.id, generator: h.generator, scheme: LEAD_KEY_SCHEMA_V1, lead_key: key, anchor_v1: a1 };
  }
  if (e["scheme"] !== LEAD_KEY_SCHEMA) return { hypothesis_id: h.id, generator: h.generator, scheme: "unknown", lead_key: key, named: String(e["scheme"]).slice(0, 100) };
  const v2 = parseV2(e); if (!v2) return refuse("whose anchor does not have the shape of key scheme 2");
  if (leadKey(v2.anchor) !== key) refuse("which is not the key of its recorded anchor");
  if (v2.anchor.repository !== repository.trim().toLowerCase()) refuse("whose anchor names another repository");
  if ((v2.anchor.mechanism_status === "unresolved") !== (v2.anchor.mechanism.length === 0)) refuse("whose mechanism status contradicts its mechanism tokens");
  if (rec.locus && (v2.anchor.class !== rec.locus.class.trim().toLowerCase() || v2.anchor.contract !== rec.locus.contract.trim().replace(/@.*$/, "") || v2.anchor.function !== normaliseFunction(rec.locus.function))) refuse("whose anchor does not describe the lead its step recorded");
  return { hypothesis_id: h.id, generator: h.generator, scheme: LEAD_KEY_SCHEMA, lead_key: key, anchor: v2.anchor, facts: v2.facts };
}

export type SnapshotIdentityResolution = { resolver: typeof LEAD_IDENTITY_RESOLVER; key_scheme: typeof LEAD_KEY_SCHEMA; decisions: IdentityDecision[]; relationships: ResolvedRelationship[]; relationships_not_listed: number };

/**
 * The investigations of one snapshot, built ONLY from stored records: the lead keys and anchors the producing steps recorded, the
 * hypothesis rows, their evidence links and their evaluations (latest per evaluator, as the status view takes them). Every recorded key
 * is verified against its recorded anchor (an integrity error otherwise). A hypothesis with no recorded key is its own, unkeyed
 * investigation: it is never guessed into another.
 */
export async function investigationsWithResolution(db: Pick<Pool, "query">, snapshotId: string): Promise<{ investigations: Investigation[]; resolution: SnapshotIdentityResolution }> {
  const none: SnapshotIdentityResolution = { resolver: LEAD_IDENTITY_RESOLVER, key_scheme: LEAD_KEY_SCHEMA, decisions: [], relationships: [], relationships_not_listed: 0 };
  const snap = (await db.query<{ repository: string; workflow_run_id: string; commit_sha: string }>("SELECT repository, workflow_run_id, commit_sha FROM repo_snapshots WHERE id = $1", [snapshotId])).rows[0];
  if (!snap) return { investigations: [], resolution: none };
  const recorded = await recordedLeadKeys(db, snap.workflow_run_id);
  const hs = (await db.query<{ id: string; claim: string; generator_kind: string; generator_id: string; generator_version: string; step_key: string | null }>(
    `SELECT h.id, h.claim, h.generator_kind, h.generator_id, h.generator_version, st.step_key FROM hypotheses h LEFT JOIN workflow_steps st ON st.id = h.produced_by_step_id
      WHERE h.snapshot_id = $1 ORDER BY h.claim COLLATE "C", h.id`, [snapshotId])).rows;
  const byId = new Map(hs.map((h) => [h.id, h]));
  const records = hs.map((h) => identityRecord({ id: h.id, generator: `${h.generator_id}@${h.generator_version}` }, recorded.get(h.id), snap.repository));
  const res = resolveIdentities(records, { snapshot_id: snapshotId, repository: snap.repository, commit_sha: snap.commit_sha });
  const out: Investigation[] = [];
  for (const g of res.groups) {
    const members = g.members.map((id) => byId.get(id)!).sort((a, b) => cmp(a.claim, b.claim) || cmp(a.id, b.id));
    const families = new Set<string>();
    for (const h of members) { const f = generatorFamily({ kind: h.generator_kind, id: h.generator_id }); if (f) families.add(f); }
    const contributions: Contribution[] = [];
    for (const h of members) {
      const gen = { kind: h.generator_kind, id: h.generator_id }; const gi = analysisIdentity(h.generator_id);
      const evidence = (await db.query<{ path: string; line_start: number; line_end: number; role: string }>(
        `SELECT s.path, s.line_start, s.line_end, he.role FROM hypothesis_evidence he JOIN evidence_spans s ON s.id = he.span_id WHERE he.hypothesis_id = $1 ORDER BY (he.role = 'primary') DESC, s.path, s.line_start`, [h.id])).rows;
      const evals = (await db.query<{ id: string; evaluator_id: string; evaluator_version: string; outcome: string; rationale: string }>(
        "SELECT id, evaluator_id, evaluator_version, outcome, rationale FROM hypothesis_evaluations WHERE hypothesis_id = $1 ORDER BY evaluator_id, created_at", [h.id])).rows;
      const latest = new Map<string, (typeof evals)[number]>(); for (const e of evals) latest.set(e.evaluator_id, e);
      contributions.push({
        hypothesis_id: h.id, generator: `${h.generator_id}@${h.generator_version}`, generator_kind: h.generator_kind, analysis_family: generatorFamily(gen), method: gi?.role === "generator" ? gi.method : null, produced_by_step: h.step_key,
        claim: h.claim, evidence: evidence.map((e) => ({ path: e.path, lines: `${e.line_start}-${e.line_end}`, role: e.role })),
        evaluations: [...latest.values()].map((e) => {
          const ei = analysisIdentity(e.evaluator_id); const relation = evaluationRelation(gen, e.evaluator_id);
          // stricter than the per-hypothesis rule: sharing a family with ANY generator of the investigation is same-family
          const relation_to_investigation: EvaluationRelation = relation === "abstention" || relation === "unknown-family" ? relation : ei && families.has(ei.analysisFamily) ? "same-family" : relation;
          return { evaluation_id: e.id, evaluator: `${e.evaluator_id}@${e.evaluator_version}`, analysis_family: ei?.analysisFamily ?? null, method: ei?.method ?? null, outcome: e.outcome, rationale: e.rationale.slice(0, 600), relation, relation_to_investigation };
        }),
      });
    }
    const all = contributions.flatMap((c) => c.evaluations.map((e) => ({ c, e })));
    const supports = all.filter((x) => x.e.outcome === "supports");
    const count = (r: EvaluationRelation) => supports.filter((x) => x.e.relation_to_investigation === r).length;
    const corroboration = { same_family: count("same-family"), cross_family: count("cross-family"), unknown_family: count("unknown-family") };
    const contradictions: Contradiction[] = [];
    for (const { c, e } of all) {
      if (e.outcome !== "contradicts" && e.outcome !== "weakens") continue;
      // every generator of the investigation asserts the lead; the opposing evaluation is kept beside each assertion it opposes
      for (const g2 of contributions) contradictions.push({
        kind: e.outcome === "contradicts" ? "refuted_by_another_engine" : "weakened_by_another_engine",
        for: { engine: g2.generator, analysis_family: g2.analysis_family, stance: "asserts", hypothesis_id: g2.hypothesis_id },
        against: { engine: e.evaluator, analysis_family: e.analysis_family, stance: e.outcome as Stance, hypothesis_id: c.hypothesis_id, evaluation_id: e.evaluation_id },
        families: familyRelation(g2.analysis_family, e.analysis_family),
        note: `${g2.generator} (${g2.analysis_family ?? "family not recorded"}) asserts the lead; ${e.evaluator} (${e.analysis_family ?? "family not recorded"}) ${e.outcome === "contradicts" ? "executed a counterexample" : "did not observe the claimed effect"} when evaluating ${c.hypothesis_id === g2.hypothesis_id ? "that hypothesis" : `the same lead as reported by ${c.generator}`}. Both records are kept; neither overrides the other without a human decision.`,
      });
      for (const s of supports) if (s.e.evaluator !== e.evaluator || s.c.hypothesis_id !== c.hypothesis_id) contradictions.push({
        kind: "evaluators_disagree",
        for: { engine: s.e.evaluator, analysis_family: s.e.analysis_family, stance: "supports", hypothesis_id: s.c.hypothesis_id },
        against: { engine: e.evaluator, analysis_family: e.analysis_family, stance: e.outcome as Stance, hypothesis_id: c.hypothesis_id, evaluation_id: e.evaluation_id },
        families: familyRelation(s.e.analysis_family, e.analysis_family),
        note: `${s.e.evaluator} supports the lead (on ${s.c.generator}'s hypothesis) while ${e.evaluator} ${e.outcome} it (on ${c.generator}'s). Both evaluations are kept.`,
      });
    }
    const has = (o: string) => all.some((x) => x.e.outcome === o);
    const assessment: Investigation["assessment"] = has("contradicts") ? "contradicted" : has("weakens") ? "weakened" : corroboration.cross_family ? "supported_cross_family" : corroboration.same_family ? "corroborated_same_family" : corroboration.unknown_family ? "supported_unknown_family" : "open";
    const generators = [...new Set(contributions.map((c) => c.generator))].sort();
    const relationships = res.relationships.filter((r) => r.a === g.investigation_id || r.b === g.investigation_id).map((r) => ({ with: r.a === g.investigation_id ? r.b : r.a, relationship: r.relationship, rule: r.rule, reason: r.reason }));
    const anchor: Investigation["anchor"] = g.anchor ? { repository: g.anchor.repository, class: g.anchor.class, file: g.facts[0]?.file ?? null, contract: g.anchor.contract, function: g.anchor.function }
      : g.anchor_v1 ? { repository: g.anchor_v1.repository, class: g.anchor_v1.class, file: g.anchor_v1.file, contract: g.anchor_v1.contract, function: g.anchor_v1.function } : null;
    out.push({
      investigation_id: g.investigation_id, lead_key: g.lead_key, key_scheme: g.key_scheme, keyed: g.status !== "unkeyed", anchor,
      identity: { status: g.status, contract_scope: g.anchor?.contract_scope ?? "", mechanism: g.anchor?.mechanism ?? [], pointers: g.facts.map((f) => ({ file: f.file, line: f.line, written: f.written })),
        unresolved_reasons: [...new Set(g.facts.map((f) => f.unresolved_reason).filter((x): x is string => !!x))], model_sha256: g.facts[0]?.resolved_against.model_sha256 ?? null },
      relationships, decisions: res.decisions.filter((d) => d.investigations.includes(g.investigation_id)),
      contributions, generators, generator_families: [...families].sort(), independent_generation: families.size >= 2, corroboration, contradictions, assessment,
      note: g.status === "unkeyed" ? "No lead key is recorded for this hypothesis by its producing step, so it is not grouped with any other."
        : g.status === "legacy" ? `Recorded under key scheme 1 (file-based). Shown as recorded${contributions.length > 1 ? `: ${contributions.length} hypotheses share the scheme-1 key, which does NOT establish that they are one issue` : ""}; not re-derived under scheme 2.`
        : g.status === "unresolved" ? "No mechanism anchor could be established for this lead, so it is its own investigation and is never merged."
        : contributions.length > 1 ? `${contributions.length} hypotheses from ${generators.length} generator(s) point at the same root-cause statement: ONE investigation. Each engine's claim and evidence is kept separately below.${families.size >= 2 ? " Generators of different analysis families reported it independently; that is independent generation, not validation." : ""}`
        : "One hypothesis has this lead key.",
    });
  }
  out.sort((a, b) => cmp(a.investigation_id, b.investigation_id));
  return { investigations: out, resolution: { resolver: LEAD_IDENTITY_RESOLVER, key_scheme: LEAD_KEY_SCHEMA, decisions: res.decisions, relationships: res.relationships, relationships_not_listed: res.relationships_not_listed } };
}
export const investigationsOfSnapshot = async (db: Pick<Pool, "query">, snapshotId: string): Promise<Investigation[]> => (await investigationsWithResolution(db, snapshotId)).investigations;

export type InvestigationSummary = {
  hypotheses: number; investigations: number; multi_engine: number; independent_generation: number; with_contradictions: number; contradictions: number; unkeyed: number; by_assessment: Record<string, number>;
  /** identity: how many investigations merged several hypotheses, how many have no mechanism anchor, how many carry a scheme-1 key, and the recorded relationships */
  merged: number; unresolved_identity: number; legacy_scheme_1: number; related_pairs: number; uncertain_pairs: number;
};
export function summariseInvestigations(list: readonly Investigation[]): InvestigationSummary {
  const by: Record<string, number> = {}; for (const i of list) by[i.assessment] = (by[i.assessment] ?? 0) + 1;
  const pairs = (rel: IdentityRelationship) => list.reduce((n, i) => n + i.relationships.filter((r) => r.relationship === rel).length, 0) / 2;
  return { hypotheses: list.reduce((n, i) => n + i.contributions.length, 0), investigations: list.length, multi_engine: list.filter((i) => i.generators.length > 1).length,
    independent_generation: list.filter((i) => i.independent_generation).length, with_contradictions: list.filter((i) => i.contradictions.length).length, contradictions: list.reduce((n, i) => n + i.contradictions.length, 0),
    unkeyed: list.filter((i) => !i.keyed).length, by_assessment: by,
    merged: list.filter((i) => i.identity.status === "resolved" && i.contributions.length > 1).length, unresolved_identity: list.filter((i) => i.identity.status === "unresolved").length, legacy_scheme_1: list.filter((i) => i.identity.status === "legacy").length,
    related_pairs: pairs("related"), uncertain_pairs: pairs("uncertain") };
}

// ------------------------------------------------------------------------------------------------------------ across snapshots (stored records)
/**
 * Cross-snapshot memory without a new table: every recorded occurrence of a lead key in any run of the repository, oldest first, from the
 * producing steps' outputs, with the scheme each occurrence was recorded under. Keys of different schemes never compare equal. (At scale
 * this scan wants an index; see db/drafts/c2-lead-identity.)
 */
export async function leadHistory(db: Pick<Pool, "query">, repository: string, key: string): Promise<Array<{ hypothesis_id: string; snapshot_id: string; commit_sha: string; generator: string; analysis_family: string | null; step_key: string; key_scheme: string; pointer_file: string | null; created_at: string }>> {
  const rows = (await db.query<{ hypothesis_id: string; snapshot_id: string; commit_sha: string; generator_kind: string; generator_id: string; generator_version: string; step_key: string; scheme: string | null; file: string | null; created_at: Date }>(
    `SELECT h.id AS hypothesis_id, h.snapshot_id, sn.commit_sha, h.generator_kind, h.generator_id, h.generator_version, st.step_key, lk.entry->>'scheme' AS scheme, lk.entry->'facts'->>'file' AS file, h.created_at
       FROM workflow_steps st CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(st.output->'lead_keys') = 'array' THEN st.output->'lead_keys' ELSE '[]'::jsonb END) AS lk(entry)
       JOIN hypotheses h ON h.id::text = lk.entry->>'hypothesis_id' AND h.workflow_run_id = st.workflow_run_id
       JOIN repo_snapshots sn ON sn.id = h.snapshot_id
      WHERE st.status = 'succeeded' AND lk.entry->>'lead_key' = $2 AND lower(sn.repository) = lower($1)
      ORDER BY h.created_at, h.id`, [repository, key])).rows;
  return rows.map((r) => ({ hypothesis_id: r.hypothesis_id, snapshot_id: r.snapshot_id, commit_sha: r.commit_sha, generator: `${r.generator_id}@${r.generator_version}`, analysis_family: generatorFamily({ kind: r.generator_kind, id: r.generator_id }), step_key: r.step_key,
    key_scheme: r.scheme ?? LEAD_KEY_SCHEMA_V1, pointer_file: r.file, created_at: r.created_at.toISOString() }));
}

/** The recorded lead keys of every analysed snapshot of a repository (at most the 200 most recent), as `continuityOf` takes them. */
export async function snapshotKeyHistory(db: Pick<Pool, "query">, repository: string): Promise<SnapshotKeys[]> {
  const rows = (await db.query<{ snapshot_id: string; commit_sha: string; created_at: Date; step_key: string; scheme: string | null; lead_keys: unknown }>(
    `SELECT sn.id AS snapshot_id, sn.commit_sha, sn.created_at, st.step_key, st.output->>'lead_key_scheme' AS scheme, st.output->'lead_keys' AS lead_keys
       FROM repo_snapshots sn JOIN workflow_steps st ON st.workflow_run_id = sn.workflow_run_id
      WHERE lower(sn.repository) = lower($1) AND sn.sealed_at IS NOT NULL AND NOT (coalesce(sn.acquisition_report, '{}'::jsonb) ? 'dependency_of') AND st.status = 'succeeded' AND st.output ? 'lead_keys'
        AND sn.id IN (SELECT id FROM repo_snapshots WHERE lower(repository) = lower($1) ORDER BY created_at DESC LIMIT 200)
      ORDER BY sn.created_at, sn.id, st.sequence`, [repository])).rows;
  const by = new Map<string, SnapshotKeys>();
  for (const r of rows) {
    const s = by.get(r.snapshot_id) ?? by.set(r.snapshot_id, { snapshot_id: r.snapshot_id, commit_sha: r.commit_sha, created_at: r.created_at.toISOString(), scheme2_steps: [], scheme2: [], scheme1_keys: 0 }).get(r.snapshot_id)!;
    if (r.scheme === LEAD_KEY_SCHEMA) s.scheme2_steps.push(r.step_key);
    for (const e of Array.isArray(r.lead_keys) ? (r.lead_keys as Array<Record<string, unknown>>) : []) {
      if (!e || typeof e["lead_key"] !== "string") continue;
      if (e["scheme"] === undefined) { s.scheme1_keys += 1; continue; }
      if (e["scheme"] !== LEAD_KEY_SCHEMA) continue;
      const v2 = parseV2(e); if (!v2 || leadKey(v2.anchor) !== e["lead_key"]) continue; // an entry that fails its own check is not used for continuity
      s.scheme2.push({ lead_key: e["lead_key"], anchor: v2.anchor, file: v2.facts.file, step_key: r.step_key });
    }
  }
  return [...by.values()];
}
export async function leadContinuityOfSnapshot(db: Pick<Pool, "query">, snapshotId: string): Promise<ContinuityReport | null> {
  const snap = (await db.query<{ repository: string }>("SELECT repository FROM repo_snapshots WHERE id = $1", [snapshotId])).rows[0];
  return snap ? continuityOf(await snapshotKeyHistory(db, snap.repository), snapshotId) : null;
}
