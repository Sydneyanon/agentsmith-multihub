import { createHash } from "node:crypto";
import { ProgramIndex } from "../../analysis/solidity/index.js";
import type { Expr, FunctionDef, Stmt } from "../../analysis/solidity/parser.js";
import { exprText } from "../../analysis/solidity/parser.js";
import type { FunctionFact, ProtocolModel } from "../../analysis/solidity/protocol-model.js";
import type { At, SharedProtocolModel } from "../../analysis/solidity/shared-model.js";
import { canonicalJson } from "../../research-state.js";

/**
 * WEIRDNESS ENGINE v0: deterministic, rule-based anomaly and inconsistency discovery. No AI, no execution, no network.
 *
 * It asks QUESTIONS of the form "why is X different from Y?" that known-pattern engines do not ask: it compares a function with its
 * comparison set (siblings in the same contract, the same file, or the snapshot) and reports where one member differs. A question is
 * NOT a finding. It names the comparison set, the file:line evidence of both sides, and a strength; nothing about exploitability.
 *
 * Inputs, and nothing else: the shared protocol model (read by hash by the caller), the P1-P3 base model it names by hash, and the
 * sealed sources (re-parsed with the same AgentSmith parser). So Weirdness SHARES THE PARSER SUBSTRATE with the structural specialists
 * and the execution validators: its own family is `weirdness-anomaly`, but its substrate is `agentsmith-solidity-parser`, and agreement
 * with a parser-family engine is corroboration on one substrate, never independent confirmation.
 *
 * The rules and every threshold are PREREGISTERED (PREREGISTRATION.md, committed before any target run). RULES_SHA256 is the hash of
 * this rule set's thresholds and version; a change after the preregistration is a post-hoc change and must be reported as one.
 */
export const WEIRDNESS_IDENTITY = { id: "weirdness-rules", version: "0", role: "generator", analysisFamily: "weirdness-anomaly", substrate: "agentsmith-solidity-parser", method: "comparative-anomaly-rules" } as const;
export const WEIRDNESS_SCHEMA = "agentsmith-weirdness-questions/0";

export const THRESHOLDS = {
  W1: { min_support: 1, min_ratio: 0.66, high_write_support: 2, verb_min_length: 3 },
  W2: { min_cowriters: 2, min_ratio: 0.66, medium_cowriters: 3 },
  W3: { min_bounded_sites: 1, high_bounded_sites: 2 },
  W4: { max_ignored_fraction: 0.5, high_used_in_contract: 2 },
  W5a: { names: "^(withdraw|claim|redeem|cashout|collect|refund|payout)" },
  W5b: { suffix: "(_?(safe|secure|fixed|checked|protected)(_?\\d+)?)$", prefix: "^(safe|secure)_?" },
} as const;
export const RULES_SHA256 = createHash("sha256").update(canonicalJson({ schema: WEIRDNESS_SCHEMA, identity: WEIRDNESS_IDENTITY, thresholds: THRESHOLDS })).digest("hex");

export type Rule = "W1" | "W2" | "W3" | "W4" | "W5a" | "W5b";
export const RULE_CLASS: Record<Rule, string> = {
  W1: "anomaly/w1-guard-gap", W2: "anomaly/w2-cowrite-gap", W3: "anomaly/w3-bound-gap", W4: "anomaly/w4-return-outlier", W5a: "anomaly/w5a-name-contradiction", W5b: "anomaly/w5b-twin-divergence",
};
export type Strength = "high" | "medium" | "low";
export type Comparand = { function: string; file: string; line: number; has: string };
export type Question = {
  id: string; rule: Rule; class: string; contract: string; function: string; function_id: string; file: string; line: number;
  /** the statements the question is about (pointers for the lead key; the first is the primary span) */
  mechanism_lines: number[]; written: string[];
  question: string; differs_in: string; comparison_scope: "contract" | "file" | "snapshot" | "twin";
  comparison_set: Comparand[]; evidence: At[]; strength: Strength;
  /** the class a validator or a Foundry template could challenge the question as; null = no validator (the question stays open) */
  challenge_as: string | null; epistemic: "derived";
};
export type WeirdnessResult = { schema: typeof WEIRDNESS_SCHEMA; rules_sha256: string; identity: typeof WEIRDNESS_IDENTITY; model: { sha256: string; base_sha256: string }; questions: Question[]; considered: Record<Rule, number> };

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const at = (file: string, a: number, b = a): At => ({ file, line_start: a, line_end: b });
const qid = (parts: unknown) => createHash("sha256").update(canonicalJson(parts)).digest("hex").slice(0, 16);

// ------------------------------------------------------------------------------------------------ syntax helpers (sealed sources)
function children(e: Expr): Array<Expr | null | undefined> {
  switch (e.k) {
    case "member": return [e.obj]; case "index": return [e.obj, e.idx]; case "call": return [e.fn, ...e.args, ...Object.values(e.opts)];
    case "unary": return [e.e]; case "binary": case "assign": return [e.l, e.r]; case "update": case "delete": return [e.e];
    case "ternary": return [e.c, e.a, e.b]; case "tuple": return e.items; case "new": return e.args; default: return [];
  }
}
function walkExpr(e: Expr | null | undefined, f: (x: Expr) => void): void { if (!e) return; f(e); for (const c of children(e)) walkExpr(c, f); }
/** the identifier at the root of a member/index chain (`refunds[msg.sender].x` -> refunds) */
export function rootId(e: Expr | null | undefined): string | null {
  while (e && (e.k === "member" || e.k === "index")) e = e.obj;
  return e && e.k === "id" ? e.name : null;
}
const mentions = (e: Expr | null | undefined): Set<string> => { const s = new Set<string>(); walkExpr(e, (x) => { const r = x.k === "id" ? x.name : null; if (r) s.add(r); }); return s; };
type Visit = { stmt: Stmt; unchecked: boolean; top: Expr | null };
/** every statement with its top-level expressions, in source order */
function eachStmt(ss: readonly Stmt[], f: (v: Visit, e: Expr | null) => void, unchecked = false): void {
  for (const s of ss) {
    const tops: Array<Expr | null> = s.k === "expr" ? [s.e] : s.k === "decl" ? [s.init] : s.k === "if" ? [s.cond] : s.k === "loop" ? [s.cond] : s.k === "return" ? [s.e] : s.k === "try" ? [s.call] : [];
    for (const t of tops) f({ stmt: s, unchecked, top: t }, t);
    if (s.k === "if") { eachStmt(s.then, f, unchecked); eachStmt(s.els, f, unchecked); }
    else if (s.k === "loop") eachStmt(s.body, f, unchecked);
    else if (s.k === "block") eachStmt(s.body, f, unchecked || s.unchecked);
    else if (s.k === "try") { eachStmt(s.body, f, unchecked); s.catches.forEach((c) => eachStmt(c, f, unchecked)); }
  }
}
/** require/assert arguments and if conditions, with the identifiers they mention */
function guardsOf(body: readonly Stmt[]): Array<{ line: number; vars: Set<string> }> {
  const out: Array<{ line: number; vars: Set<string> }> = [];
  eachStmt(body, (v, top) => {
    if (v.stmt.k === "if" && top) out.push({ line: v.stmt.line, vars: mentions(top) });
    walkExpr(top, (x) => { if (x.k === "call" && x.fn.k === "id" && (x.fn.name === "require" || x.fn.name === "assert")) out.push({ line: x.line, vars: mentions({ k: "tuple", items: x.args, line: x.line }) }); });
  });
  return out;
}
export type ValueCall = { kind: "send" | "call"; line: number; ignored: boolean; text: string };
/** `.send(..)`, `.call(..)`, `.call{value:..}(..)`, `.call.value(..)(..)` (with any `.gas(..)`), and whether the result is discarded */
export function valueCalls(body: readonly Stmt[]): ValueCall[] {
  const out: ValueCall[] = [];
  const kindOf = (e: Expr): "send" | "call" | null => {
    if (e.k !== "call") return null;
    let fn: Expr = e.fn;
    if (fn.k === "call") fn = fn.fn; // `.call{value: x}(..)` or `.call.value(x)(..)`
    while (fn.k === "member" && (fn.name === "value" || fn.name === "gas")) fn = fn.obj;
    if (fn.k === "call") { fn = fn.fn; while (fn.k === "member" && (fn.name === "value" || fn.name === "gas")) fn = fn.obj; }
    if (fn.k !== "member") return null;
    if (fn.name === "send") return "send";
    if (fn.name === "call" && !(fn.obj.k === "id" && fn.obj.name === "abi")) return "call";
    return null;
  };
  eachStmt(body, (v, top) => {
    const seen = new Set<Expr>();
    walkExpr(top, (x) => {
      const k = kindOf(x); if (!k) return;
      // the inner `.call.value(x)` of `.call.value(x)()` is part of the outer call: count the outermost only
      for (const c of children(x)) walkExpr(c, (y) => { if (kindOf(y)) seen.add(y); });
      if (seen.has(x)) return;
      out.push({ kind: k, line: x.line, ignored: v.stmt.k === "expr" && v.top === x, text: exprText(x).slice(0, 160) });
    });
  });
  return out;
}
export type ArithSite = { variable: string; op: "add" | "sub" | "mul"; line: number; checked: "safemath" | "none"; unchecked_block: boolean; text: string };
/** arithmetic updates of the given state variables: `v += x`, `v = v + x`, `v++`, and SafeMath `v = v.add(x)` (checked) */
export function arithSites(body: readonly Stmt[], stateVars: ReadonlySet<string>): ArithSite[] {
  const out: ArithSite[] = [];
  const opOf = (s: string): ArithSite["op"] | null => (s.startsWith("+") ? "add" : s.startsWith("-") ? "sub" : s.startsWith("*") ? "mul" : null);
  eachStmt(body, (v, top) => walkExpr(top, (x) => {
    const push = (variable: string, op: ArithSite["op"], checked: ArithSite["checked"]) => out.push({ variable, op, line: x.line, checked, unchecked_block: v.unchecked, text: exprText(x).slice(0, 160) });
    if (x.k === "update") { const r = rootId(x.e); if (r && stateVars.has(r)) push(r, x.op === "++" ? "add" : "sub", "none"); return; }
    if (x.k !== "assign") return; const r = rootId(x.l); if (!r || !stateVars.has(r)) return;
    if (x.op !== "=") { const op = opOf(x.op); if (op) push(r, op, "none"); return; }
    const rhs = x.r;
    if (rhs.k === "binary") { const op = opOf(rhs.op); if (op && (rootId(rhs.l) === r || rootId(rhs.r) === r)) push(r, op, "none"); return; }
    if (rhs.k === "call" && rhs.fn.k === "member" && ["add", "sub", "mul"].includes(rhs.fn.name) && rootId(rhs.fn.obj) === r) push(r, rhs.fn.name as ArithSite["op"], "safemath");
  }));
  return out;
}
/** lines that write the given state variables (assignment, update, delete) */
function writeLines(body: readonly Stmt[], stateVars: ReadonlySet<string>, only?: ReadonlySet<string>): Array<{ variable: string; line: number }> {
  const out: Array<{ variable: string; line: number }> = [];
  eachStmt(body, (_v, top) => walkExpr(top, (x) => {
    const target = x.k === "assign" ? x.l : x.k === "update" || x.k === "delete" ? x.e : null; const r = rootId(target);
    if (r && stateVars.has(r) && (!only || only.has(r))) out.push({ variable: r, line: x.line });
  }));
  return out;
}
/** `pragma solidity` of a file: does the compiler check arithmetic (>= 0.8)? null when no pragma */
export function checkedArithmetic(text: string): boolean | null {
  const m = /pragma\s+solidity\s+[^;]*?(\d+)\.(\d+)/.exec(text); if (!m) return null;
  return Number(m[1]) > 0 || Number(m[2]) >= 8;
}
const verb = (name: string) => (/^_*([a-z]+)/.exec(name)?.[1] ?? "").toLowerCase();

// ------------------------------------------------------------------------------------------------ the rules
export function weirdnessQuestions(input: { sources: ReadonlyArray<{ path: string; text: string }>; shared: SharedProtocolModel; sharedSha256: string; base: ProtocolModel }): WeirdnessResult {
  const { sources, base } = input; const ix = new ProgramIndex(sources);
  const text = new Map(sources.map((s) => [s.path, s.text]));
  const qs: Question[] = []; const considered: Record<Rule, number> = { W1: 0, W2: 0, W3: 0, W4: 0, W5a: 0, W5b: 0 };
  const defOf = (f: FunctionFact): FunctionDef | null => {
    const c = ix.contracts.get(f.declaredIn); if (!c) return null;
    return c.functions.find((d) => d.name === f.name && d.startLine === f.evidence.lineStart) ?? c.functions.find((d) => d.name === f.name && d.file === f.evidence.file) ?? null;
  };
  const types = new Map<string, Map<string, { type: string; constant: boolean }>>();
  for (const c of base.components) types.set(c.id, new Map(c.stateVariables.map((v) => [v.name, { type: v.type, constant: v.constant || v.immutable }])));
  const stateVarsOf = (component: string): Set<string> => new Set(ix.linearize(component).flatMap((c) => c.stateVars.filter((v) => !v.constant).map((v) => v.name)));
  const push = (q: Omit<Question, "id" | "class" | "epistemic">) => qs.push({ ...q, id: qid([q.rule, q.function_id, q.differs_in]), class: RULE_CLASS[q.rule], epistemic: "derived" });
  const where = (f: FunctionFact) => `${f.evidence.file}:${f.evidence.lineStart}`;

  const byComponent = new Map<string, FunctionFact[]>();
  for (const f of base.functions) if (f.component === f.declaredIn && f.kind === "function" && f.entryPoint && f.mutability !== "view" && f.mutability !== "pure" && f.mutability !== "constant")
    (byComponent.get(f.component) ?? byComponent.set(f.component, []).get(f.component)!).push(f);

  for (const [component, fns] of [...byComponent.entries()].sort(([a], [b]) => cmp(a, b))) {
    const vt = types.get(component) ?? new Map(); const sv = stateVarsOf(component);
    const scalar = (v: string) => { const t = vt.get(v); return !!t && !t.constant && !/^mapping/.test(t.type.trim()); };
    const writes = new Map(fns.map((f) => [f.id, new Set(f.stateWrites)]));

    // ---------------- W1: a guard or modifier present on comparable functions but missing on one
    const callerType = new Set<string>();
    for (const m of new Set(fns.flatMap((f) => f.modifiers))) { const carriers = fns.filter((f) => f.modifiers.includes(m)); if (carriers.length && carriers.every((f) => f.callerGuarded)) callerType.add(m); }
    const feats = (f: FunctionFact) => new Set([...f.modifiers.filter((m) => !callerType.has(m)), ...(f.callerGuarded ? ["caller-restricted"] : [])]);
    for (const f of fns) {
      const wf = writes.get(f.id)!; if (!wf.size) continue;
      const comp = fns.filter((g) => g !== f && writes.get(g.id)!.size).map((g) => ({ g, byWrite: [...writes.get(g.id)!].some((v) => wf.has(v) && scalar(v)), byName: verb(g.name).length >= THRESHOLDS.W1.verb_min_length && verb(g.name) === verb(f.name) }))
        .filter((c) => c.byWrite || c.byName);
      if (!comp.length) continue; considered.W1++;
      const ff = feats(f);
      for (const x of [...new Set(comp.flatMap((c) => [...feats(c.g)]))].sort()) {
        if (ff.has(x)) continue;
        const having = comp.filter((c) => feats(c.g).has(x)); const ratio = having.length / comp.length;
        if (having.length < THRESHOLDS.W1.min_support || ratio < THRESHOLDS.W1.min_ratio) continue;
        const writeSupport = having.filter((c) => c.byWrite).length;
        const strength: Strength = writeSupport >= THRESHOLDS.W1.high_write_support ? "high" : writeSupport >= 1 ? "medium" : "low";
        const shared = [...wf].filter((v) => having.some((c) => writes.get(c.g.id)!.has(v)));
        const d = defOf(f); const wl = d?.body ? writeLines(d.body, sv, new Set(shared.length ? shared : wf)) : [];
        const what = x === "caller-restricted" ? "a caller restriction (a modifier or a check on msg.sender)" : `the modifier ${x}`;
        push({ rule: "W1", contract: component, function: f.name, function_id: f.id, file: f.evidence.file, line: wl[0]?.line ?? f.evidence.lineStart, mechanism_lines: wl.length ? [wl[0]!.line] : [], written: shared.sort(),
          question: `Why does ${f.id} (${where(f)}) lack ${what}, when ${having.length} of ${comp.length} comparable function(s) in ${component} have it (${having.map((c) => c.g.id).join(", ")})${shared.length ? `, writing the same state (${shared.join(", ")})` : ", by name"}?`,
          differs_in: `missing:${x}`, comparison_scope: "contract", comparison_set: comp.map((c) => ({ function: c.g.id, file: c.g.evidence.file, line: c.g.evidence.lineStart, has: feats(c.g).has(x) ? x : `-${x}` })),
          evidence: [at(f.evidence.file, f.evidence.lineStart, f.evidence.lineEnd), ...having.map((c) => at(c.g.evidence.file, c.g.evidence.lineStart))], strength, challenge_as: x === "caller-restricted" ? "access-control" : null });
      }
    }

    // ---------------- W2: state written in one path but not in sibling paths that write the same related variables
    const vars = [...new Set(fns.flatMap((f) => f.stateWrites))].filter((v) => vt.has(v) ? !vt.get(v)!.constant : sv.has(v)).sort();
    const writersOf = (v: string) => fns.filter((f) => writes.get(f.id)!.has(v));
    const gaps = new Map<string, { f: FunctionFact; missing: string; via: Set<string>; co: Set<FunctionFact> }>();
    for (const a of vars) for (const b of vars) {
      if (a === b) continue; const wa = writersOf(a); const co = wa.filter((f) => writes.get(f.id)!.has(b)); considered.W2++;
      if (co.length < THRESHOLDS.W2.min_cowriters || co.length / wa.length < THRESHOLDS.W2.min_ratio) continue;
      for (const f of wa) if (!writes.get(f.id)!.has(b)) { const k = `${f.id}|${b}`; const g = gaps.get(k) ?? gaps.set(k, { f, missing: b, via: new Set(), co: new Set() }).get(k)!; g.via.add(a); co.forEach((c) => g.co.add(c)); }
    }
    for (const g of [...gaps.values()].sort((x, y) => cmp(x.f.id, y.f.id) || cmp(x.missing, y.missing))) {
      const d = defOf(g.f); const wl = d?.body ? writeLines(d.body, sv, g.via) : []; const co = [...g.co].sort((x, y) => cmp(x.id, y.id));
      push({ rule: "W2", contract: component, function: g.f.name, function_id: g.f.id, file: g.f.evidence.file, line: wl[0]?.line ?? g.f.evidence.lineStart, mechanism_lines: wl.length ? [wl[0]!.line] : [], written: [...g.via].sort(),
        question: `Why does ${g.f.id} (${where(g.f)}) update ${[...g.via].sort().join(", ")} without updating ${g.missing}, when ${co.length} other function(s) that write ${[...g.via].sort().join(", ")} also write ${g.missing} (${co.map((c) => c.id).join(", ")})?`,
        differs_in: `missing-write:${g.missing}`, comparison_scope: "contract", comparison_set: co.map((c) => ({ function: c.id, file: c.evidence.file, line: c.evidence.lineStart, has: `writes ${g.missing}` })),
        evidence: [at(g.f.evidence.file, g.f.evidence.lineStart, g.f.evidence.lineEnd), ...co.map((c) => at(c.evidence.file, c.evidence.lineStart))], strength: co.length >= THRESHOLDS.W2.medium_cowriters ? "medium" : "low", challenge_as: null });
    }

    // ---------------- W3: arithmetic on a variable that is checked or bounded in some places but not others
    type Site = ArithSite & { fn: FunctionFact; bounded: boolean };
    const sites: Site[] = [];
    for (const f of fns) {
      const d = defOf(f); if (!d?.body) continue; const guards = guardsOf(d.body);
      for (const s of arithSites(d.body, sv)) sites.push({ ...s, fn: f, bounded: s.checked === "safemath" || guards.some((g) => g.line <= s.line && g.vars.has(s.variable)) });
    }
    const groups = new Map<string, Site[]>(); for (const s of sites) { const k = `${s.variable}|${s.op}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(s); }
    for (const [k, ss] of [...groups.entries()].sort(([a], [b]) => cmp(a, b))) {
      considered.W3++; const bounded = ss.filter((s) => s.bounded);
      if (bounded.length < THRESHOLDS.W3.min_bounded_sites) continue;
      for (const s of ss.filter((x) => !x.bounded && !bounded.some((b) => b.fn === x.fn))) {
        const checkedC = checkedArithmetic(text.get(s.fn.evidence.file) ?? "") === true && !s.unchecked_block;
        const strength: Strength = checkedC ? "low" : bounded.length >= THRESHOLDS.W3.high_bounded_sites ? "high" : "medium";
        const [variable, op] = k.split("|") as [string, ArithSite["op"]];
        push({ rule: "W3", contract: component, function: s.fn.name, function_id: s.fn.id, file: s.fn.evidence.file, line: s.line, mechanism_lines: [s.line], written: [variable],
          question: `Why is the ${op} on ${variable} in ${s.fn.id} (${s.fn.evidence.file}:${s.line}: ${s.text}) unbounded, when ${bounded.length} other ${op} site(s) on ${variable} are checked or bounded (${bounded.map((b) => `${b.fn.id} at ${b.fn.evidence.file}:${b.line}, ${b.checked === "safemath" ? "SafeMath" : "guarded"}`).join("; ")})?${checkedC ? " (the compiler checks arithmetic here: a business bound, not an overflow, is the question)" : ""}`,
          differs_in: `unbounded:${variable}:${op}:${s.line}`, comparison_scope: "contract", comparison_set: bounded.map((b) => ({ function: b.fn.id, file: b.fn.evidence.file, line: b.line, has: b.checked === "safemath" ? "safemath" : "guard" })),
          evidence: [at(s.fn.evidence.file, s.line), ...bounded.map((b) => at(b.fn.evidence.file, b.line))], strength, challenge_as: !checkedC && (op === "add" || op === "mul") ? "integer-overflow" : null });
      }
    }

    // ---------------- W5a: a function named withdraw/claim/... that transfers value but records no state change
    const re5a = new RegExp(THRESHOLDS.W5a.names, "i");
    for (const f of fns) {
      if (!re5a.test(f.name)) continue; considered.W5a++;
      const transfers = base.callEdges.filter((e) => e.from === f.id && (e.kind === "send" || e.kind === "transfer" || e.kind === "low-level-call"));
      if (!transfers.length || f.stateWrites.length) continue;
      push({ rule: "W5a", contract: component, function: f.name, function_id: f.id, file: f.evidence.file, line: transfers[0]!.evidence.lineStart, mechanism_lines: [transfers[0]!.evidence.lineStart], written: [],
        question: `Why does ${f.id} (${where(f)}), named like a payout, transfer value (${transfers.map((t) => `${t.kind} at ${t.evidence.file}:${t.evidence.lineStart}`).join(", ")}) without recording any state change (no balance decreased, no claim marked)?`,
        differs_in: "payout-without-state-change", comparison_scope: "contract", comparison_set: [], evidence: [at(f.evidence.file, f.evidence.lineStart, f.evidence.lineEnd), ...transfers.map((t) => at(t.evidence.file, t.evidence.lineStart))], strength: "medium", challenge_as: null });
    }

    // ---------------- W5b: a safe/secure/fixed twin whose structure differs from its sibling in the guarded aspect
    const suf = new RegExp(THRESHOLDS.W5b.suffix, "i"); const pre = new RegExp(THRESHOLDS.W5b.prefix, "i");
    for (const v of fns) {
      const stem = v.name.replace(suf, "").replace(pre, ""); if (stem === v.name || !stem) continue;
      const b = fns.find((g) => g !== v && g.name.toLowerCase() === stem.toLowerCase()); if (!b) continue; considered.W5b++;
      const dv = defOf(v); const db = defOf(b); if (!dv?.body || !db?.body) continue;
      const aspects = (f: FunctionFact, d: FunctionDef) => {
        const calls = valueCalls(d.body!); const wl = writeLines(d.body!, sv); const firstCall = Math.min(...calls.map((c) => c.line), Infinity);
        return { guard: [...feats(f)].sort().join(",") || null, bound: [...new Set(guardsOf(d.body!).filter((g) => !calls.some((c) => c.line === g.line)).flatMap((g) => [...g.vars].filter((x) => sv.has(x))))].sort().join(",") || null,
          checked_calls: calls.length && calls.every((c) => !c.ignored) ? "all value-call results checked" : null,
          effects_first: calls.length && wl.length && wl.every((w) => w.line < firstCall) ? "state written before the external call" : null };
      };
      const av = aspects(v, dv); const ab = aspects(b, db);
      const CH: Record<string, string | null> = { guard: "access-control", bound: "integer-overflow", checked_calls: "unchecked-call", effects_first: "reentrancy" };
      for (const key of Object.keys(av) as Array<keyof typeof av>) {
        if (av[key] === ab[key]) continue;
        // call-shaped aspects compare only when BOTH twins make a value call (`.transfer` has no result to check)
        if ((key === "checked_calls" || key === "effects_first") && (!valueCalls(dv.body).length || !valueCalls(db.body).length)) continue;
        // the variant has the aspect and the base lacks it: the question is on the base; the reverse (a "safe" variant weaker) is on the variant
        const [on, other, has, strength] = av[key] && !ab[key] ? [b, v, av[key]!, "medium" as Strength] : !av[key] && ab[key] ? [v, b, ab[key]!, "high" as Strength] : [b, v, `${av[key]} vs ${ab[key]}`, "low" as Strength];
        push({ rule: "W5b", contract: component, function: on.name, function_id: on.id, file: on.evidence.file, line: on.evidence.lineStart, mechanism_lines: [], written: [],
          question: `Why does ${on.id} (${where(on)}) differ from its named twin ${other.id} (${where(other)}) in ${key.replace("_", " ")}: the twin has ${has}, this one does not?`,
          differs_in: `twin:${other.name}:${key}`, comparison_scope: "twin", comparison_set: [{ function: other.id, file: other.evidence.file, line: other.evidence.lineStart, has }],
          evidence: [at(on.evidence.file, on.evidence.lineStart, on.evidence.lineEnd), at(other.evidence.file, other.evidence.lineStart, other.evidence.lineEnd)], strength, challenge_as: CH[key] ?? null });
      }
    }
  }

  // ---------------- W4: a value transfer whose result is ignored, unlike its comparison set (contract, else file, else snapshot)
  type Site4 = ValueCall & { fn: FunctionFact; component: string; file: string };
  const all: Site4[] = [];
  for (const fns of byComponent.values()) for (const f of fns) { const d = defOf(f); if (d?.body) for (const c of valueCalls(d.body)) all.push({ ...c, fn: f, component: f.component, file: f.evidence.file }); }
  all.sort((a, b) => cmp(a.file, b.file) || a.line - b.line);
  for (const s of all) {
    if (!s.ignored) continue; considered.W4++;
    const others = (p: (o: Site4) => boolean) => all.filter((o) => o !== s && o.kind === s.kind && p(o));
    const scopes: Array<[Question["comparison_scope"], Site4[]]> = [["contract", others((o) => o.component === s.component)], ["file", others((o) => o.file === s.file)], ["snapshot", others(() => true)]];
    const [scope, set] = scopes.find(([, x]) => x.length) ?? ["snapshot", []];
    const used = set.filter((o) => !o.ignored); const ignoredFraction = (set.length - used.length + 1) / (set.length + 1);
    if (!used.length || ignoredFraction > THRESHOLDS.W4.max_ignored_fraction) continue;
    const strength: Strength = scope === "contract" ? (used.length >= THRESHOLDS.W4.high_used_in_contract ? "high" : "medium") : "low";
    push({ rule: "W4", contract: s.component, function: s.fn.name, function_id: s.fn.id, file: s.file, line: s.line, mechanism_lines: [s.line], written: [],
      question: `Why does ${s.fn.id} ignore the result of ${s.text} (${s.file}:${s.line}), when ${used.length} of ${set.length} other ${s.kind} site(s) in the same ${scope} check it (${used.slice(0, 5).map((u) => `${u.fn.id} at ${u.file}:${u.line}`).join("; ")})?`,
      differs_in: `ignored-${s.kind}:${s.line}`, comparison_scope: scope, comparison_set: set.slice(0, 20).map((o) => ({ function: o.fn.id, file: o.file, line: o.line, has: o.ignored ? "ignored" : "checked" })),
      evidence: [at(s.file, s.line), ...used.slice(0, 5).map((u) => at(u.file, u.line))], strength, challenge_as: "unchecked-call" });
  }

  qs.sort((a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(a.rule, b.rule) || cmp(a.id, b.id));
  const unique = qs.filter((q, i) => qs.findIndex((x) => x.id === q.id) === i);
  return { schema: WEIRDNESS_SCHEMA, rules_sha256: RULES_SHA256, identity: WEIRDNESS_IDENTITY, model: { sha256: input.sharedSha256, base_sha256: input.shared.base.sha256 }, questions: unique, considered };
}
