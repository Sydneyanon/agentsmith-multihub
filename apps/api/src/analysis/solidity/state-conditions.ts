/**
 * SHARED PROTOCOL MODEL, SCHEMA 2: the state conditions extension.
 *
 * Schema 2 is schema 1 (unchanged, read by its own hash) PLUS this separate document. Nothing in a schema 1 document, its builder,
 * its hash or its readers changes: this document names the schema 1 document it extends by hash and adds one section,
 * `state_conditions`, which schema 1 does not have.
 *
 * What it records: every condition on an entry point that is NOT a check on who the caller is (schema 1 records those, in
 * `actors_permissions`): pause flags, deadlines and time windows, one-time initialisation flags, reentrancy locks, per-account
 * conditions, input validation, and conditions whose inputs could not be resolved. For each state variable such a condition reads,
 * it records every function that writes it, how, and whether that write is reachable without a caller check.
 *
 * Epistemics, field by field (never one label for a whole fact):
 *   parsed   the condition's text, the state variables it names, where it is, and each write's text: read directly from the source;
 *   derived  the condition's kind and every "guarded"/"open" judgement: a fixed, named rule applied to parsed facts;
 *   unknown  what a condition depends on when it calls a function or contract this analysis does not resolve.
 * Nothing in this document has been executed or tested. A tested result is a separate record (the decision ledger), never folded in.
 */
import { createHash } from "node:crypto";
import { guardSide } from "./authority.js";
import { ProgramIndex } from "./index.js";
import type { Expr, FunctionDef, Stmt } from "./parser.js";
import { Analyzer } from "./specialists.js";
import type { Ev } from "./trace.js";
import { SHARED_MODEL_SCHEMA, type At } from "./shared-model.js";

export const STATE_CONDITIONS_SCHEMA = "agentsmith-shared-protocol-model/2";
export const STATE_CONDITIONS_BUILDER = "state-conditions/1";
/**
 * Builder version 2 (lessons L1 and L2 of eval/dev/brain-h2-nssc-1, fixed on synthetic fixtures only). Version 1 stays the default
 * and byte-identical (hypothesize-state.frozen.test.ts). Version 2 adds:
 *   - a write whose function body runs only under a modifier's `if (<call>) _;` gate, with no caller check found, is
 *     caller_guarded UNKNOWN (rule body-gated-by-unresolved-call), not false: the gate may be a caller check the model cannot see;
 *   - the declaring contract of every variable a condition reads or a write writes, so roles can be looked up where they live;
 *   - two writes to one variable on the same line are both recorded (lesson L7: version 1 kept the first, which could hide a
 *     write not keyed by the caller behind one that is).
 */
export const STATE_CONDITIONS_BUILDER_2 = "state-conditions/2";

export type ConditionKind = "reentrancy-lock" | "initialisation" | "deadline" | "time" | "pause" | "payment" | "input" | "unresolved" | "accounting" | "per-account" | "state";
/** The classification rules, in the order they are tried. Fixed before any measurement; a change is a new builder version. */
export const CONDITION_RULES: ReadonlyArray<{ kind: ConditionKind; rule: string; basis: string }> = [
  { kind: "reentrancy-lock", rule: "C1-lock", basis: "reads a reentrancy-lock variable (lock role, or a lock modifier assumed by its name)" },
  { kind: "initialisation", rule: "C2-initialised-flag", basis: "reads a one-time initialisation flag (an `initializer` modifier assumed by its name, or a boolean whose name says initialised)" },
  { kind: "deadline", rule: "C3-time-against-state", basis: "compares block time or number with a state variable" },
  { kind: "time", rule: "C4-time-only", basis: "compares block time or number with a constant or an argument" },
  { kind: "pause", rule: "C5-pause-name", basis: "reads a boolean whose name says paused, stopped, halted, frozen, active, enabled, open or live (name only)" },
  { kind: "payment", rule: "C6-msg-value", basis: "reads msg.value and no state" },
  { kind: "unresolved", rule: "C7-calls-out", basis: "calls a function or another contract (type conversions and hashing excepted): what the result depends on is not resolved here" },
  { kind: "input", rule: "C8-arguments-only", basis: "reads no state, time or value: a check on the arguments" },
  { kind: "accounting", rule: "C9-ledger-or-aggregate", basis: "every state variable it reads is a ledger or an aggregate (schema 1 state roles)" },
  { kind: "per-account", rule: "C10-keyed-by-caller", basis: "reads a mapping entry keyed by msg.sender" },
  { kind: "state", rule: "C11-other-state", basis: "any other condition on state" },
];

export type StateCondition = {
  id: string; component: string; function: string; entry_point: boolean;
  at: At[]; enforcement: "reverting" | "early-return";
  /** how the condition is reached: in the function itself, or through a modifier or internal call (parsed from the inlined trace) */
  via: string[];
  text: { value: string; epistemic: "parsed" };
  reads: { value: string[]; epistemic: "parsed"; note: string };
  keyed_by_caller: { value: boolean; epistemic: "parsed" };
  uses_time: { value: boolean; epistemic: "parsed" };
  kind: { value: ConditionKind; epistemic: "derived" | "unknown"; rule: string; basis: string; assumed: string | null };
  /** builder state-conditions/2 only: the contract that declares each variable read (parsed from the inheritance chain) */
  reads_declared_in?: { value: Record<string, string>; epistemic: "parsed" };
};
export type StateWrite = {
  component: string; variable: string; function: string; entry_point: boolean; at: At[];
  text: { value: string; epistemic: "parsed" };
  keyed_by_caller: { value: boolean; epistemic: "parsed" };
  /** derived: a caller check was found on the function's trace, or the write sits in a branch a caller check decides. Found, never certified sufficient. */
  caller_guarded: { value: boolean; epistemic: "derived"; rule: string } | { value: null; epistemic: "unknown"; rule: string };
  /** builder state-conditions/2 only: the contract that declares the variable */
  declared_in?: string;
};
export type StateConditionsDoc = {
  schema: typeof STATE_CONDITIONS_SCHEMA; builder: typeof STATE_CONDITIONS_BUILDER | typeof STATE_CONDITIONS_BUILDER_2;
  extends: { schema: typeof SHARED_MODEL_SCHEMA; sha256: string; base_sha256: string };
  snapshot: { repository: string; commit_sha: string; manifest_sha256: string };
  inputs: Array<{ file: string; sha256: string }>;
  sections: {
    state_conditions: {
      status: "computed"; epistemic: "derived";
      provenance: { analysis: string; version: string; method: string };
      note: string; rules: typeof CONDITION_RULES;
      conditions: StateCondition[]; writes: StateWrite[];
      counts: Record<ConditionKind, number> & { conditions: number; entry_points_with_conditions: number; callee_side_skipped: number };
      not_modelled: string[];
    };
  };
};

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const at = (file: string, a: number, b = a): At => ({ file, line_start: a, line_end: b });
const sig = (f: FunctionDef) => (f.kind === "function" ? `${f.name}(${f.params.map((p) => p.type).join(",")})` : f.kind === "constructor" ? `constructor@${f.contract}` : f.kind);
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const TIME = /\bblock\s*\.\s*(timestamp|number)\b|\bnow\b/;
const BY_CALLER = /\[\s*msg\s*\.\s*sender\s*\]/;
const INIT_NAME = /initiali[sz]|^_?init(ed)?$/i;
const PAUSE_NAME = /paus|stop|halt|frozen|freez|emergenc|active|enabled|^_?open|live/i;

const NOT_A_CALL = /^(u?int\d*|address|bytes\d*|bool|string|byte|payable|keccak256|sha3|sha256|ripemd160|abi|type|uint|int)$/;
/** true when the condition text calls something other than a type conversion or a hash (parsed from the text) */
export function callsOut(text: string): boolean { return [...text.replace(/\babi\.(?:encode\w*|decode)\b/g, "abi").matchAll(/([A-Za-z_]\w*)\s*\(/g)].some((m) => !NOT_A_CALL.test(m[1]!)); }

/** Canonical JSON (sorted keys): the hash is a function of the content only. */
export function canonical(x: unknown): string {
  return JSON.stringify(x, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v));
}

export function classifyCondition(c: { reads: string[]; text: string; assumed: string | null }, varType: (name: string) => string | null, roleKinds: (name: string) => string[]): StateCondition["kind"] {
  const real = c.reads.filter((r) => !r.startsWith("<"));
  const pick = (kind: ConditionKind, epistemic: "derived" | "unknown" = "derived") => { const r = CONDITION_RULES.find((x) => x.kind === kind)!; return { value: kind, epistemic, rule: r.rule, basis: r.basis, assumed: c.assumed }; };
  if (c.reads.some((r) => r.startsWith("<lock:")) || real.some((r) => roleKinds(r).includes("lock"))) return pick("reentrancy-lock");
  if (c.reads.includes("<initialized>") || real.some((r) => INIT_NAME.test(r) && /^bool/.test(varType(r) ?? ""))) return pick("initialisation");
  const time = TIME.test(c.text);
  if (time && real.length) return pick("deadline");
  if (time) return pick("time");
  if (real.some((r) => PAUSE_NAME.test(r) && /^bool/.test(varType(r) ?? ""))) return pick("pause");
  if (!real.length && /\bmsg\s*\.\s*value\b/.test(c.text)) return pick("payment");
  if (callsOut(c.text)) return pick("unresolved", "unknown");
  if (!real.length) return pick("input");
  if (real.every((r) => roleKinds(r).some((k) => k === "ledger" || k === "aggregate"))) return pick("accounting");
  if (BY_CALLER.test(c.text)) return pick("per-account");
  return pick("state");
}

const hasCallExpr = (e: Expr | null | undefined): boolean => {
  if (!e) return false;
  switch (e.k) {
    case "call": { const n = e.fn.k === "id" ? e.fn.name : e.fn.k === "member" ? e.fn.name : ""; return (!NOT_A_CALL.test(n) && n !== "") || hasCallExpr(e.fn) || e.args.some(hasCallExpr); }
    case "member": return hasCallExpr(e.obj);
    case "index": return hasCallExpr(e.obj) || hasCallExpr(e.idx);
    case "unary": return hasCallExpr(e.e);
    case "binary": case "assign": return hasCallExpr(e.l) || hasCallExpr(e.r);
    case "ternary": return hasCallExpr(e.c) || hasCallExpr(e.a) || hasCallExpr(e.b);
    case "tuple": return e.items.some(hasCallExpr);
    default: return false;
  }
};
const placeholderIn = (ss: Stmt[]): boolean => ss.some((st) => st.k === "placeholder" || (st.k === "if" && (placeholderIn(st.then) || placeholderIn(st.els)))
  || ((st.k === "block" || st.k === "loop") && placeholderIn(st.body)) || (st.k === "try" && (placeholderIn(st.body) || st.catches.some(placeholderIn))));
/** a modifier whose `_` is reached only through an `if` on a call's result (parsed); unconditional `_` anywhere means not gated */
const gatedByCall = (m: FunctionDef): boolean => {
  const body = m.body ?? [];
  const bare = (ss: Stmt[]): boolean => ss.some((st) => st.k === "placeholder" || (st.k === "block" && bare(st.body)));
  if (bare(body)) return false;
  const walk = (ss: Stmt[]): boolean => ss.some((st) => (st.k === "if" && hasCallExpr(st.cond) && (placeholderIn(st.then) || placeholderIn(st.els))) || (st.k === "block" && walk(st.body)));
  return walk(body);
};

/**
 * Builds the schema 2 extension of a schema 1 document. PURE: the same sources and the same schema 1 hash always give the same bytes.
 * It re-traces the sources with the same analyzer schema 1 used; it reads nothing from the schema 1 document but its identity.
 */
export function buildStateConditions(sources: ReadonlyArray<{ path: string; text: string }>, extendsModel: { sha256: string; base_sha256: string }, snapshot: StateConditionsDoc["snapshot"], options: { builder?: typeof STATE_CONDITIONS_BUILDER | typeof STATE_CONDITIONS_BUILDER_2 } = {}): { doc: StateConditionsDoc; json: string; sha256: string } {
  const v2 = options.builder === STATE_CONDITIONS_BUILDER_2;
  const ix = new ProgramIndex(sources); const an = new Analyzer(ix);
  const inherited = ix.inheritedByDeployable();
  const conditions: StateCondition[] = []; const writes: StateWrite[] = []; const notModelled = new Set<string>(); let calleeSide = 0;
  const contracts = [...ix.contracts.values()].filter((c) => c.kind !== "interface" && !(c.kind === "abstract" && inherited.has(c.name))).sort((a, b) => cmp(`${a.file}\u0000${a.name}`, `${b.file}\u0000${b.name}`));
  for (const c of contracts) {
    const deployable = c.kind === "contract";
    const seen = new Set<string>(); const fns: FunctionDef[] = [];
    for (const k of deployable ? ix.linearize(c.name) : [c]) for (const f of k.functions) {
      if (!f.body || !(f.kind === "function" || f.kind === "receive" || f.kind === "fallback" || f.kind === "constructor")) continue;
      const s = sig(f); if (seen.has(s)) continue; seen.add(s); fns.push(f.contract === c.name ? f : { ...f, contract: c.name });
    }
    const surface = fns.filter((f) => f.kind === "constructor" || f.visibility === "public" || f.visibility === "external");
    const roles = an.roles(c.name);
    const roleKinds = (n: string) => roles.find((v) => v.variable === n)?.roles.map((r) => r.role as string) ?? [];
    const varType = (n: string) => ix.stateVar(c.name, n)?.type ?? null;
    const declaredIn = (n: string) => ix.stateVar(c.name, n)?.owner ?? c.name;
    const traced = surface.map((f) => ({ f, id: `${c.name}.${sig(f)}`, t: an.trace(f) }));
    const condVars = new Set<string>();
    for (const { f, id, t } of traced) {
      if (f.kind === "constructor") continue;
      const entry = (f.visibility === "external" || f.visibility === "public") && f.mutability !== "view" && f.mutability !== "pure";
      const seenAt = new Set<string>();
      for (const e of t.events) {
        if (e.k !== "guard" || e.auth) continue;
        if (guardSide(ix, c.name, e) === "callee-side") { calleeSide++; continue; } // a check inside another contract is that contract's condition
        const key = `${e.file}:${e.line}:${e.text}`; if (seenAt.has(key)) continue; seenAt.add(key);
        const kind = classifyCondition({ reads: e.reads, text: e.text, assumed: e.assumed ?? null }, varType, roleKinds);
        for (const r of e.reads) if (!r.startsWith("<")) condVars.add(r);
        if (e.reads.some((r) => r.startsWith("<"))) notModelled.add(`${c.name}: ${e.reads.filter((r) => r.startsWith("<")).join(", ")} is a stand-in for storage a modifier assumed by its name keeps; its real variable and writers are not modelled`);
        conditions.push({
          id: `${id}@${e.file}:${e.line}`, component: c.name, function: id, entry_point: entry, at: [at(e.file, e.line)], enforcement: e.reverting ? "reverting" : "early-return",
          via: e.chain.map((fr) => `${fr.fn} (${fr.contract})`),
          text: { value: e.text.slice(0, 300), epistemic: "parsed" },
          reads: { value: [...e.reads].sort(), epistemic: "parsed", note: "state variables named directly in the condition; a variable read inside a function the condition calls is not listed" },
          keyed_by_caller: { value: BY_CALLER.test(e.text), epistemic: "parsed" }, uses_time: { value: TIME.test(e.text), epistemic: "parsed" }, kind,
          ...(v2 ? { reads_declared_in: { value: Object.fromEntries([...e.reads].filter((r) => !r.startsWith("<")).sort().map((r) => [r, declaredIn(r)])), epistemic: "parsed" as const } } : {}),
        });
      }
    }
    for (const { f, id, t } of traced) {
      const entry = f.kind !== "constructor" && (f.visibility === "external" || f.visibility === "public") && f.mutability !== "view" && f.mutability !== "pure";
      const fnGuarded = t.events.some((e) => e.k === "guard" && e.auth && guardSide(ix, c.name, e) !== "callee-side");
      const gates = v2 ? f.modifiers.map((mu) => ix.findModifier(c.name, mu.name)).filter((m): m is FunctionDef => !!m && gatedByCall(m)).map((m) => `modifier ${m.name}`) : [];
      const seenW = new Set<string>();
      for (const e of t.events) {
        if (e.k !== "write" || !condVars.has(e.variable)) continue;
        const w = e as Extract<Ev, { k: "write" }>; const key = v2 ? `${w.variable}:${w.file}:${w.line}:${w.text}` : `${w.variable}:${w.file}:${w.line}`; if (seenW.has(key)) continue; seenW.add(key); // v2 (lesson L7): two writes on one line are two writes
        const gated = !fnGuarded && !w.prot && gates.length > 0 && !gates.includes(w.chain[0]?.fn ?? "");
        writes.push({ component: c.name, variable: w.variable, function: id, entry_point: entry, at: [at(w.file, w.line)], text: { value: w.text.slice(0, 300), epistemic: "parsed" },
          keyed_by_caller: { value: w.keyedByCaller, epistemic: "parsed" },
          caller_guarded: gated ? { value: null, epistemic: "unknown", rule: "body-gated-by-unresolved-call" }
            : { value: fnGuarded || w.prot, epistemic: "derived", rule: fnGuarded ? "caller-check-on-function-trace" : w.prot ? "inside-caller-checked-branch" : "no-caller-check-found" },
          ...(v2 ? { declared_in: declaredIn(w.variable) } : {}) });
      }
    }
  }
  conditions.sort((a, b) => cmp(a.id, b.id)); writes.sort((a, b) => cmp(`${a.component}.${a.variable}\u0000${a.function}\u0000${a.at[0]!.line_start}`, `${b.component}.${b.variable}\u0000${b.function}\u0000${b.at[0]!.line_start}`));
  const counts = Object.fromEntries(CONDITION_RULES.map((r) => [r.kind, conditions.filter((x) => x.kind.value === r.kind).length])) as Record<ConditionKind, number>;
  const doc: StateConditionsDoc = {
    schema: STATE_CONDITIONS_SCHEMA, builder: v2 ? STATE_CONDITIONS_BUILDER_2 : STATE_CONDITIONS_BUILDER,
    extends: { schema: SHARED_MODEL_SCHEMA, sha256: extendsModel.sha256, base_sha256: extendsModel.base_sha256 }, snapshot,
    inputs: sources.map((s) => ({ file: s.path, sha256: sha(s.text) })).sort((a, b) => cmp(a.file, b.file)),
    sections: { state_conditions: {
      status: "computed", epistemic: "derived",
      provenance: { analysis: "state-conditions", version: v2 ? STATE_CONDITIONS_BUILDER_2 : STATE_CONDITIONS_BUILDER, method: "non-authorising guards on each entry point's inlined trace (the same tracer as schema 1), classified by the fixed rules; writers of every variable those guards read, from the traces of the callable surface and constructors" },
      note: "A condition is described, never certified. Kinds are rules over parsed text, names and roles; `pause` and `initialisation` by name can be wrong. Nothing here was executed or tested.",
      rules: CONDITION_RULES, conditions, writes,
      counts: { ...counts, conditions: conditions.length, entry_points_with_conditions: new Set(conditions.filter((x) => x.entry_point).map((x) => x.function)).size, callee_side_skipped: calleeSide },
      not_modelled: [...notModelled].sort().concat([
        "conditions inside called contracts (callee-side) are counted, not described",
        "a condition that reads state only through a function it calls is classified unresolved; its inputs are not followed",
        "storage written through assembly, delegatecall or another contract is not seen as a write",
        "cross-contract relations: a writer in one contract and a condition in another are not connected",
      ]) },
    },
  };
  const json = canonical(doc);
  return { doc, json, sha256: sha(json) };
}

export type StateConditionsRead = { available: true; sha256: string; doc: StateConditionsDoc } | { available: false; reason: string };
/**
 * Reads the schema 2 extension of a run by the hash its analysis step recorded, re-hashes it, and checks that it extends the very
 * schema 1 model the same step recorded. A mismatch is an error, never repaired. A run analysed before schema 2 has none: that is
 * an answer ("not recorded"), not a failure.
 */
export async function readStateConditionsOfRun(db: { query: <R extends Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[] }> }, runId: string): Promise<StateConditionsRead> {
  const o = (await db.query<{ sha: string | null; model: string | null; stored: boolean | null }>(
    `SELECT output->>'state_conditions_sha256' AS sha, output->>'shared_model_sha256' AS model, (output->>'state_conditions_stored')::boolean AS stored FROM workflow_steps
      WHERE workflow_run_id = $1 AND step_key = 'analyze_structure' AND status = 'succeeded'`, [runId])).rows[0];
  if (!o) return { available: false, reason: "no successful structural-analysis step is recorded for this run" };
  if (!o.sha) return { available: false, reason: "this run was analysed before schema 2: no state conditions were recorded (its schema 1 model is unaffected)" };
  if (o.stored === false) return { available: false, reason: `the state conditions ${o.sha} were not stored (larger than one blob, or the schema 1 model was not stored)` };
  const blob = (await db.query<{ content: Buffer }>("SELECT content FROM research_blobs WHERE content_sha256 = $1", [o.sha])).rows[0];
  if (!blob) return { available: false, reason: `the recorded state conditions ${o.sha} are not stored` };
  const json = blob.content.toString("utf8");
  if (sha(json) !== o.sha) throw new Error(`the state conditions do not match the hash they were read by (${o.sha})`);
  const doc = JSON.parse(json) as StateConditionsDoc;
  if (doc.schema !== STATE_CONDITIONS_SCHEMA || doc.sections?.state_conditions?.status !== "computed") throw new Error("the state conditions document does not have schema 2's shape");
  if (doc.extends.sha256 !== o.model) throw new Error("the state conditions extend another schema 1 model than the analysis step recorded");
  return { available: true, sha256: o.sha, doc };
}
