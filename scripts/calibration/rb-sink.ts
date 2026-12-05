/**
 * B9 step 3: the a-priori randomness rule `RB-SINK/1` (eval/brief/B9/step3-randomness-rule.md, PARKED/DRAFT), read as written down in
 * eval/brief/B9/step3-rule-resolutions.md (R0-R16) before any data was parsed. It marks a Solidity file when one function draws a
 * random choice from a block value (source -> sink) and that choice decides something (effect). A mark raises engine class
 * `weak-randomness`, which counts for library class `bad-randomness` only. capabilities.ts and classes.ts are not changed.
 *
 * The analysis is pure over the source text (`rbSink`). The development run re-scores stored cells and sources, runs no engine and
 * makes no network call:
 *
 *   npx tsx scripts/calibration/rb-sink.ts --library <cells.json> --library-store <dir> --mutation <cells.json> \
 *     --mutation-entries <entries.json> --mutation-store <dir> --real-store <dir> [--out eval/brief/B9]
 *
 * The main path refuses to run until eval/brief/B9/step3-dev-plan.json pins (by sha256) the rule, its resolutions, the plan, this
 * script, its tests, the parser, n30.ts, classes.ts, the lockfile and every input, and each pin matches the file on disk. Every
 * source read is checked against the pinned source manifest. Development data only: a gain here is not evidence.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseSolidity, type ContractDef, type Expr, type FunctionDef, type ParsedFile, type Stmt } from "../../apps/api/src/analysis/solidity/parser.js";
import { INCUMBENT, hit, type Cell } from "./n30.js";

export const RULE = "RB-SINK/1";
export const ENGINE_CLASS = "weak-randomness";
export const LIBRARY_CLASS = "bad-randomness";

// ------------------------------------------------------------------ the rule
export type Source = "block.timestamp" | "now" | "block.number" | "blockhash" | "block.blockhash" | "block.difficulty" | "block.prevrandao";
const TIMESTAMP: ReadonlySet<Source> = new Set(["block.timestamp", "now"]);
const BLOCK_MEMBERS = new Set(["timestamp", "number", "difficulty", "prevrandao"]);
/** R4: binary operators taint passes through (arithmetic and bitwise) */
const PASS_BIN = new Set(["+", "-", "*", "/", "%", "**", "&", "|", "^", "<<", ">>", ">>>"]);
const PASS_UNARY = new Set(["-", "+", "~"]);
const HASHES = new Set(["keccak256", "sha3", "sha256", "ripemd160"]);
const CONVERSION = /^(u?int\d*|bytes\d+|byte|address|payable|bool)$/;
const EQ = new Set(["==", "!="]);
const ORDER = new Set(["<", "<=", ">", ">="]);

export type SinkKind = "s1" | "s2" | "s3" | "s4";
export type EffectKind = "e1" | "e2" | "e3";
export type SinkReport = { kind: SinkKind; line: number; effects: EffectKind[] };
export type FunctionReport = { contract: string; name: string; line: number; sinks: SinkReport[]; marks: boolean };
export type FileReport = { status: "marked" | "clean" | "unparsed"; reason?: string; functions: string[]; detail: FunctionReport[] };

/** R4: a call that passes taint (elementary conversion, the four hashes, abi.encode / abi.encodePacked) */
function passingCall(e: Extract<Expr, { k: "call" }>): boolean {
  const f = e.fn;
  if (f.k === "id") return CONVERSION.test(f.name) || HASHES.has(f.name);
  return f.k === "member" && f.obj.k === "id" && f.obj.name === "abi" && (f.name === "encode" || f.name === "encodePacked");
}

/** R9: the nodes of `e` reached without entering a call other than a taint-passing one */
export function reach(e: Expr | null | undefined, out: Set<Expr> = new Set()): Set<Expr> {
  if (!e) return out;
  out.add(e);
  switch (e.k) {
    case "member": reach(e.obj, out); break;
    case "index": reach(e.obj, out); reach(e.idx, out); break;
    case "call": if (passingCall(e)) for (const a of e.args) reach(a, out); break;
    case "unary": case "update": case "delete": reach(e.e, out); break;
    case "binary": case "assign": reach(e.l, out); reach(e.r, out); break;
    case "ternary": reach(e.c, out); reach(e.a, out); reach(e.b, out); break;
    case "tuple": for (const i of e.items) reach(i, out); break;
    default: break;
  }
  return out;
}

/** every node of `e` (full descent), for finding effects and conditional expressions written in a statement */
function walkAll(e: Expr | null | undefined, fn: (x: Expr) => void): void {
  if (!e) return;
  fn(e);
  switch (e.k) {
    case "member": walkAll(e.obj, fn); break;
    case "index": walkAll(e.obj, fn); walkAll(e.idx, fn); break;
    case "call": walkAll(e.fn, fn); for (const a of e.args) walkAll(a, fn); for (const o of Object.values(e.opts)) walkAll(o, fn); break;
    case "unary": case "update": case "delete": walkAll(e.e, fn); break;
    case "binary": case "assign": walkAll(e.l, fn); walkAll(e.r, fn); break;
    case "ternary": walkAll(e.c, fn); walkAll(e.a, fn); walkAll(e.b, fn); break;
    case "tuple": for (const i of e.items) walkAll(i, fn); break;
    case "new": for (const a of e.args) walkAll(a, fn); break;
    default: break;
  }
}

/** the expressions a statement holds itself (nested statements are separate entries) */
function ownExprs(s: Stmt): Expr[] {
  switch (s.k) {
    case "expr": return [s.e];
    case "decl": return s.init ? [s.init] : [];
    case "if": return [s.cond];
    case "loop": return s.cond ? [s.cond] : [];
    case "return": return s.e ? [s.e] : [];
    case "try": return [s.call];
    default: return [];
  }
}
function children(s: Stmt): Stmt[] {
  switch (s.k) {
    case "if": return [...s.then, ...s.els];
    case "loop": case "block": return s.body;
    case "try": return [...s.body, ...s.catches.flat()];
    default: return [];
  }
}
type Info = { s: Stmt; idx: number; end: number };
/** pre-order statement list (R5 source order); `end` is the index of the last descendant */
function flatten(body: Stmt[]): Info[] {
  const out: Info[] = [];
  const go = (s: Stmt) => { const info: Info = { s, idx: out.length, end: out.length }; out.push(info); for (const c of children(s)) go(c); info.end = out.length - 1; };
  for (const s of body) go(s);
  return out;
}

/** R10: a branch ends in return / revert / throw / require(false…), looked up through nested blocks */
function endsInExit(branch: Stmt[]): boolean {
  const last = branch[branch.length - 1]; if (!last) return false;
  if (last.k === "return" || last.k === "revert") return true;
  if (last.k === "block") return endsInExit(last.body);
  if (last.k === "expr" && last.e.k === "call" && last.e.fn.k === "id" && last.e.fn.name === "require") { const a = last.e.args[0]; return a?.k === "bool" && a.v === false; }
  return false;
}

const isArrayType = (t: string | undefined) => t !== undefined && !/^\s*mapping\b/.test(t) && /\[/.test(t);

/** state variables visible to a contract: its own, then bases defined in the same file (most-derived first, by name) */
function stateVarsOf(c: ContractDef, byName: Map<string, ContractDef>): Map<string, string> {
  const out = new Map<string, string>(); const seen = new Set<string>();
  const go = (x: ContractDef) => {
    if (seen.has(x.name)) return; seen.add(x.name);
    for (const v of x.stateVars) if (!out.has(v.name)) out.set(v.name, v.type);
    for (const b of [...x.bases].reverse()) { const d = byName.get(b); if (d) go(d); }
  };
  go(c); return out;
}

type Ctx = { state: Map<string, string>; params: Set<string>; returns: Set<string>; locals: Map<string, string> };
const isLocal = (ctx: Ctx, n: string) => ctx.locals.has(n) || ctx.returns.has(n);
const declared = (ctx: Ctx, n: string) => isLocal(ctx, n) || ctx.params.has(n) || ctx.state.has(n);

/** R11: a value transfer at call node `e`: its recipient and amount */
function valueTransfer(e: Expr): { recipient: Expr | null; amount: Expr | null } | null {
  if (e.k !== "call") return null;
  const f = e.fn;
  if (f.k === "member" && (f.name === "transfer" || f.name === "send") && e.args.length === 1) return { recipient: f.obj, amount: e.args[0]! };
  if (f.k === "member" && f.name === "call" && e.opts.value) return { recipient: f.obj, amount: e.opts.value };
  if (f.k === "id" && (f.name === "selfdestruct" || f.name === "suicide")) return { recipient: e.args[0] ?? null, amount: null };
  return null;
}

/** R12: the root identifier of a write target and the index expressions along its path */
function targetPath(t: Expr): { root: string | null; indexes: Expr[] } {
  const indexes: Expr[] = []; let x: Expr = t;
  for (;;) {
    if (x.k === "index") { if (x.idx) indexes.push(x.idx); x = x.obj; continue; }
    if (x.k === "member") { x = x.obj; continue; }
    break;
  }
  return { root: x.k === "id" ? x.name : null, indexes };
}
function isStateTarget(t: Expr, ctx: Ctx, storageLocals: Set<string>): { indexes: Expr[] } | null {
  const { root, indexes } = targetPath(t); if (root === null) return null;
  if (isLocal(ctx, root) || ctx.params.has(root)) return storageLocals.has(root) && ctx.locals.has(root) ? { indexes } : null;
  return ctx.state.has(root) ? { indexes } : null;
}
/** R12: the state writes at node `e`: the assigned value (or push argument) and the indexes along the target */
function stateWrites(e: Expr, ctx: Ctx, storageLocals: Set<string>): Array<{ rhs: Expr | null; indexes: Expr[] }> {
  const out: Array<{ rhs: Expr | null; indexes: Expr[] }> = [];
  const add = (t: Expr | null, rhs: Expr | null) => { if (!t) return; const w = isStateTarget(t, ctx, storageLocals); if (w) out.push({ rhs, indexes: w.indexes }); };
  if (e.k === "assign") {
    if (e.l.k === "tuple") e.l.items.forEach((it, i) => add(it, e.r.k === "tuple" ? (e.r.items[i] ?? null) : e.r)); else add(e.l, e.r);
  } else if (e.k === "update" || e.k === "delete") add(e.e, null);
  else if (e.k === "call" && e.fn.k === "member" && (e.fn.name === "push" || e.fn.name === "pop")) add(e.fn.obj, e.fn.name === "push" ? (e.args[0] ?? null) : null);
  return out;
}

function analyseFunction(f: FunctionDef, c: ContractDef, byName: Map<string, ContractDef>): FunctionReport {
  const body = f.body ?? [];
  const ctx: Ctx = { state: stateVarsOf(c, byName), params: new Set(f.params.map((p) => p.name).filter((n): n is string => !!n)),
    returns: new Set(f.returns.map((p) => p.name).filter((n): n is string => !!n)), locals: new Map() };
  const stmts = flatten(body);
  const storageLocals = new Set<string>();
  for (const { s } of stmts) if (s.k === "decl") s.names.forEach((n, i) => { if (!n) return; ctx.locals.set(n, s.types[i] ?? ""); if (/\bstorage\b/.test(s.types[i] ?? "")) storageLocals.add(n); });

  // --- clause 2 and 3: taint in source order, sinks found as they are met
  const taint = new Map<string, { src: Set<Source>; from: Set<Expr> }>(); // tainted locals
  const nodeTaint = new Map<Expr, Set<Source> | null>();                    // the taint each node had when it was met
  const sinks = new Map<Expr, SinkKind>();
  const derivedFrom = (rhs: Expr): Set<Expr> => {
    const out = new Set<Expr>();
    for (const n of reach(rhs)) {
      if (sinks.has(n)) out.add(n);
      if (n.k === "id" && isLocal(ctx, n.name) && nodeTaint.get(n)) for (const s of taint.get(n.name)?.from ?? []) out.add(s);
    }
    return out;
  };
  const taintLocal = (name: string | null, rhs: Expr | null) => {
    if (!name || !rhs || !isLocal(ctx, name) || taint.has(name)) return;
    const t = nodeTaint.get(rhs); if (!t) return;
    taint.set(name, { src: new Set(t), from: derivedFrom(rhs) });
  };
  const union = (...xs: Array<Set<Source> | null>) => { const out = new Set<Source>(); for (const x of xs) for (const s of x ?? []) out.add(s); return out.size ? out : null; };
  const visit = (e: Expr | null | undefined): Set<Source> | null => {
    if (!e) return null;
    let t: Set<Source> | null = null;
    switch (e.k) {
      case "id":
        if (e.name === "now" && !declared(ctx, "now")) t = new Set<Source>(["now"]);
        else if (isLocal(ctx, e.name)) t = taint.get(e.name)?.src ?? null;
        break;
      case "member":
        if (e.obj.k === "id" && e.obj.name === "block" && !declared(ctx, "block") && BLOCK_MEMBERS.has(e.name)) t = new Set<Source>([`block.${e.name}` as Source]);
        else visit(e.obj);
        break;
      case "index": {
        visit(e.obj); const it = visit(e.idx);
        if (it && e.obj.k === "id") {
          const n = e.obj.name;
          const type = ctx.locals.has(n) ? ctx.locals.get(n) : (ctx.params.has(n) || ctx.returns.has(n)) ? undefined : ctx.state.get(n);
          if (isArrayType(type)) sinks.set(e, "s2");
        }
        break;
      }
      case "call": {
        const args = e.args.map((a) => visit(a)); for (const o of Object.values(e.opts)) visit(o);
        if (e.fn.k === "id" && e.fn.name === "blockhash" && !declared(ctx, "blockhash")) t = new Set<Source>(["blockhash"]);
        else if (e.fn.k === "member" && e.fn.name === "blockhash" && e.fn.obj.k === "id" && e.fn.obj.name === "block") t = new Set<Source>(["block.blockhash"]);
        else if (passingCall(e)) t = union(...args);
        else visit(e.fn);
        break;
      }
      case "unary": { const x = visit(e.e); if (PASS_UNARY.has(e.op)) t = x; break; }
      case "binary": {
        const l = visit(e.l); const r = visit(e.r);
        if (PASS_BIN.has(e.op)) t = union(l, r);
        if (e.op === "%" && l) sinks.set(e, "s1");
        if (EQ.has(e.op) && (l || r)) sinks.set(e, "s3");
        if (ORDER.has(e.op) && [l, r].some((x) => x && [...x].some((s) => !TIMESTAMP.has(s)))) sinks.set(e, "s4");
        break;
      }
      case "assign": {
        visit(e.r); const lt = visit(e.l);
        if (e.op === "%=" && lt) sinks.set(e, "s1");
        if (e.l.k === "id") taintLocal(e.l.name, e.r);
        else if (e.l.k === "tuple") e.l.items.forEach((it, i) => { if (it?.k === "id") taintLocal(it.name, e.r.k === "tuple" ? (e.r.items[i] ?? null) : e.r); });
        break;
      }
      case "update": case "delete": visit(e.e); break;
      case "ternary": visit(e.c); visit(e.a); visit(e.b); break;
      case "tuple": for (const i of e.items) visit(i); break;
      case "new": for (const a of e.args) visit(a); break;
      default: break;
    }
    nodeTaint.set(e, t);
    return t;
  };
  for (const { s } of stmts) {
    for (const e of ownExprs(s)) visit(e);
    if (s.k === "decl" && s.init) {
      if (s.names.length > 1 && s.init.k === "tuple") s.names.forEach((n, i) => taintLocal(n, s.init!.k === "tuple" ? (s.init!.items[i] ?? null) : null));
      else for (const n of s.names) taintLocal(n, s.init);
    }
  }

  // --- clause 4: effects
  const effects = new Map<Expr, Set<EffectKind>>([...sinks.keys()].map((k) => [k, new Set<EffectKind>()]));
  const credit = (target: Expr | null | undefined, kind: EffectKind) => { if (target) for (const s of derivedFrom(target)) effects.get(s)?.add(kind); };
  const hasEffect = stmts.map(({ s }) => { let yes = false; for (const e of ownExprs(s)) walkAll(e, (x) => { if (valueTransfer(x) || stateWrites(x, ctx, storageLocals).length) yes = true; }); return yes; });
  const regionHas = (from: number, to: number) => { for (let i = from; i <= to; i++) if (hasEffect[i]) return true; return false; };
  const gate = (cond: Expr, regions: Array<[number, number]>) => {
    if (!regions.some(([a, b]) => regionHas(a, b))) return;
    for (const n of reach(cond)) effects.get(n)?.add("e1");
  };
  const last = stmts.length - 1;
  for (const info of stmts) {
    const { s, idx, end } = info;
    // (e1) gates
    if (s.k === "expr" && s.e.k === "call" && s.e.fn.k === "id" && (s.e.fn.name === "require" || s.e.fn.name === "assert") && s.e.args[0]) gate(s.e.args[0], [[end + 1, last]]);
    if (s.k === "if") gate(s.cond, [[idx + 1, end], ...(endsInExit(s.then) || endsInExit(s.els) ? [[end + 1, last] as [number, number]] : [])]);
    if (s.k === "loop" && s.cond) gate(s.cond, [[idx + 1, end]]);
    for (const e of ownExprs(s)) walkAll(e, (x) => { if (x.k === "ternary") gate(x.c, [[idx, end]]); });
    // (e2) recipient / amount of a value transfer, value or index of a state write; (e3) return
    for (const e of ownExprs(s)) walkAll(e, (x) => {
      const v = valueTransfer(x); if (v) { credit(v.recipient, "e2"); credit(v.amount, "e2"); }
      for (const w of stateWrites(x, ctx, storageLocals)) { credit(w.rhs, "e2"); for (const i of w.indexes) credit(i, "e2"); }
      if (x.k === "assign" && x.l.k === "id" && ctx.returns.has(x.l.name)) credit(x.r, "e3");
    });
    if (s.k === "return") credit(s.e, "e3");
  }
  const reports: SinkReport[] = [...sinks].map(([n, kind]) => ({ kind, line: n.line, effects: [...(effects.get(n) ?? [])].sort() }));
  return { contract: c.name, name: f.name, line: f.startLine, sinks: reports, marks: reports.some((r) => r.effects.length > 0) };
}

/** RB-SINK/1 on one file's source text (pure). */
export function rbSink(source: string, file = "input.sol"): FileReport {
  let parsed: ParsedFile;
  try { parsed = parseSolidity(file, source); } catch (e) { return { status: "unparsed", reason: `parser threw: ${(e as Error).message}`, functions: [], detail: [] }; }
  const bad = parsed.problems.find((p) => p.startsWith("not well-formed"));
  if (bad) return { status: "unparsed", reason: bad, functions: [], detail: [] };
  if (!parsed.contracts.length) return { status: "unparsed", reason: "no contract, library or interface", functions: [], detail: [] };
  const byName = new Map(parsed.contracts.map((c) => [c.name, c]));
  const detail: FunctionReport[] = [];
  for (const c of parsed.contracts) for (const f of c.functions) if (f.body) { const r = analyseFunction(f, c, byName); if (r.sinks.length) detail.push(r); }
  const functions = detail.filter((d) => d.marks).map((d) => `${d.contract}.${d.name}`);
  return { status: functions.length ? "marked" : "clean", functions, detail };
}

// ------------------------------------------------------------------ statistics and metrics
const LOGF: number[] = [0];
const logFact = (n: number) => { for (let i = LOGF.length; i <= n; i++) LOGF.push(LOGF[i - 1]! + Math.log(i)); return LOGF[n]!; };
const pmf = (k: number, n: number, p: number) => (p <= 0 ? (k === 0 ? 1 : 0) : p >= 1 ? (k === n ? 1 : 0) : Math.exp(logFact(n) - logFact(k) - logFact(n - k) + k * Math.log(p) + (n - k) * Math.log(1 - p)));
const cdf = (k: number, n: number, p: number) => { let s = 0; for (let i = 0; i <= k; i++) s += pmf(i, n, p); return Math.min(1, s); };
const bisect = (f: (p: number) => number, target: number, increasing: boolean) => {
  let lo = 0; let hi = 1;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; const v = f(mid); if ((v < target) === increasing) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
};
/** two-sided 95% Clopper-Pearson interval for k successes of n */
export function clopperPearson(k: number, n: number, alpha = 0.05): { lower: number; upper: number } | null {
  if (n === 0) return null;
  const lower = k === 0 ? 0 : bisect((p) => 1 - cdf(k - 1, n, p), alpha / 2, true);
  const upper = k === n ? 1 : bisect((p) => cdf(k, n, p), alpha / 2, false);
  return { lower, upper };
}

type Entry = { id: string; class: string; parts?: Record<string, { where?: string | null; sha256?: string | null } | undefined> };
export type Marks = ReadonlyMap<string, FileReport>; // key `${entry}|${version}`
const key = (entry: string, version: string) => `${entry}|${version}`;
const ran = (c: Cell) => c.engine === "slither" && c.state === "ran";
const share = (a: number, b: number) => (b ? a / b : null);
const fnName = (s: string) => s.replace(/\(.*$/, "").split(".").pop()!.trim();

/** the per-set development metrics under the incumbent and the candidate (incumbent ∪ RB-SINK/1), never pooled */
export function measureSet(cells: readonly Cell[], entries: readonly Entry[], marks: Marks) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const slither = cells.filter((c) => ran(c) && byId.has(c.entry));
  const inc = (c: Cell) => hit(c, LIBRARY_CLASS, INCUMBENT).file;
  const rule = (c: Cell) => marks.get(key(c.entry, c.version))?.status === "marked";
  const cand = (c: Cell) => inc(c) || rule(c);
  const vul = slither.filter((c) => c.version === "vulnerable"); const fixed = slither.filter((c) => c.version === "fixed");
  const isCls = (c: Cell) => byId.get(c.entry)!.class === LIBRARY_CLASS;
  const prec = (pick: (c: Cell) => boolean) => {
    const m = vul.filter(pick); const k = m.filter(isCls).length; const by_class: Record<string, number> = {};
    for (const c of m) { const x = byId.get(c.entry)!.class; by_class[x] = (by_class[x] ?? 0) + 1; }
    return { marked: m.length, of_class: k, share: share(k, m.length), cp95: clopperPearson(k, m.length), by_class, ids: m.map((c) => c.entry).sort() };
  };
  const labelled = vul.filter(isCls);
  const recall = (pick: (c: Cell) => boolean) => { const d = labelled.filter(pick); return { labelled: labelled.length, detected: d.length, share: share(d.length, labelled.length), ids: d.map((c) => c.entry).sort() }; };
  const fa = (pick: (c: Cell) => boolean) => { const f = fixed.filter(pick); return { analysed: fixed.length, flagged: f.length, rate: share(f.length, fixed.length), ids: f.map((c) => c.entry).sort() }; };
  const own = (c: Cell, m: "inc" | "cand") => hit(c, byId.get(c.entry)!.class, INCUMBENT).file || (m === "cand" && isCls(c) && rule(c));
  const unparsed = slither.filter((c) => marks.get(key(c.entry, c.version))?.status === "unparsed");
  const missingSource = slither.filter((c) => !marks.has(key(c.entry, c.version)));
  const ruleFixed = fixed.filter(rule); const fixedByClass: Record<string, number> = {};
  for (const c of ruleFixed) { const x = byId.get(c.entry)!.class; fixedByClass[x] = (fixedByClass[x] ?? 0) + 1; }
  return {
    slither_ran: { vulnerable: vul.length, fixed: fixed.length },
    unparsed: { n: unparsed.length, ids: unparsed.map((c) => key(c.entry, c.version)).sort() },
    no_source: { n: missingSource.length, ids: missingSource.map((c) => key(c.entry, c.version)).sort() },
    precision: { incumbent: prec(inc), candidate: prec(cand), rule_added: prec((c) => rule(c) && !inc(c)), rule_alone: prec(rule) },
    prevalence_null: { ran: vul.length, of_class: labelled.length, share: share(labelled.length, vul.length) },
    recall: { incumbent: recall(inc), candidate: recall(cand) },
    false_alarms_own_class: { incumbent: fa((c) => own(c, "inc")), candidate: fa((c) => own(c, "cand")) },
    rule_fixed_fires: { n: ruleFixed.length, of: fixed.length, by_class: fixedByClass, ids: ruleFixed.map((c) => c.entry).sort() },
  };
}
export type SetMetrics = ReturnType<typeof measureSet>;

/** the rule's adoption criteria 1-6 (step3-randomness-rule.md), read on one development set; adopts nothing */
export function criteria(m: SetMetrics) {
  const c = m.precision.candidate; const i = m.precision.incumbent; const reasons: string[] = [];
  const enough = m.prevalence_null.of_class >= 3 && c.marked >= 6;
  if (!enough) reasons.push(`criterion 5: ${m.prevalence_null.of_class} labelled (needs 3) and ${c.marked} counted (needs 6)`);
  const c1 = c.share !== null && c.share >= 0.5; if (!c1) reasons.push(`criterion 1: class precision ${c.of_class}/${c.marked} below 50%`);
  const c2 = c.cp95 !== null && c.cp95.lower > 0.5;
  const c3 = c.share !== null && i.share !== null && c.share > i.share && m.prevalence_null.share !== null && c.share > m.prevalence_null.share;
  if (!c3) reasons.push(`criterion 3: class precision ${c.of_class}/${c.marked} not strictly above the incumbent ${i.of_class}/${i.marked} and the prevalence null ${m.prevalence_null.of_class}/${m.prevalence_null.ran}`);
  const c4 = m.recall.candidate.detected > m.recall.incumbent.detected; if (!c4) reasons.push(`criterion 4: recall ${m.recall.candidate.detected} not above the incumbent ${m.recall.incumbent.detected}`);
  const a = m.false_alarms_own_class.candidate.rate; const b = m.false_alarms_own_class.incumbent.rate;
  const noisy = a !== null && b !== null && a - b > 0.1;
  const verdict = !enough ? "INSUFFICIENT" : !(c1 && c3 && c4) ? "FAIL" : c2 ? "PASS" : "PASS (point estimate)";
  return { verdict, criterion_2_cp_lower_above_half: c2, noisy, adoptable_without_call: verdict === "PASS" && !noisy, reasons };
}

export type Miss = { id: string; class: string; function: string };
type Outcome = "not-ran" | "none" | "file" | "function";
const RANK: Record<Outcome, number> = { "not-ran": -1, none: 0, file: 1, function: 2 };
/** metric: the real-pair misses whose Slither outcome changes when the rule's marks are added (only bad-randomness pairs can move) */
export function missesMoved(cells: readonly Cell[], misses: readonly Miss[], marks: Marks) {
  const entries = misses.map((m) => {
    const c = cells.find((x) => x.entry === m.id && x.version === "vulnerable" && ran(x));
    const fns = m.function.split(/\s*,\s*/).filter(Boolean);
    let incumbent: Outcome = "not-ran";
    if (c) { const h = hit(c, m.class, INCUMBENT, { lines: [], functions: fns }); incumbent = h.at ? "function" : h.file ? "file" : "none"; }
    let candidate = incumbent;
    const r = c ? marks.get(key(m.id, "vulnerable")) : undefined;
    if (c && m.class === LIBRARY_CLASS && r?.status === "marked") {
      const ro: Outcome = r.functions.some((f) => fns.map(fnName).includes(fnName(f))) ? "function" : "file";
      if (RANK[ro] > RANK[candidate]) candidate = ro;
    }
    return { id: m.id, incumbent, candidate };
  });
  const moved = entries.filter((e) => e.incumbent !== e.candidate);
  return { n: misses.length, slither_ran: entries.filter((e) => e.incumbent !== "not-ran").length, changed: moved.length, moved };
}

// ------------------------------------------------------------------ run guard and main
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
export const PLAN_JSON = "eval/brief/B9/step3-dev-plan.json";
export const PINNED_FILES = ["eval/brief/B9/step3-randomness-rule.md", "eval/brief/B9/step3-rule-resolutions.md", "eval/brief/B9/step3-dev-plan.md",
  "scripts/calibration/rb-sink.ts", "scripts/calibration/rb-sink.test.ts", "apps/api/src/analysis/solidity/parser.ts", "apps/api/src/analysis/solidity/lexer.ts",
  "scripts/calibration/n30.ts", "apps/api/src/library/classes.ts", "package-lock.json"] as const;
export const PINNED_INPUTS = ["library_cells", "library_entries", "mutation_cells", "mutation_entries", "real_cells", "real_entries", "real_misses", "source_manifest"] as const;
export type InputName = (typeof PINNED_INPUTS)[number];

/** the plan gate: every pin in step3-dev-plan.json is a 64-hex sha256 of an existing file that matches it */
export function pinProblems(root: string, inputs: Readonly<Record<InputName, string>>): string[] {
  const pj = join(root, PLAN_JSON);
  if (!existsSync(pj)) return [`${PLAN_JSON} does not exist (the plan is not pinned)`];
  let pins: { files?: Record<string, unknown>; inputs?: Record<string, unknown> };
  try { pins = JSON.parse(readFileSync(pj, "utf8")) as typeof pins; } catch { return [`${PLAN_JSON} is not JSON`]; }
  const problems: string[] = [];
  const check = (what: string, pin: unknown, path: string) => {
    if (typeof pin !== "string" || !HEX64.test(pin)) problems.push(`${what}: pin is not a 64-hex sha256`);
    else if (!existsSync(path)) problems.push(`${what}: ${path} does not exist`);
    else if (sha(readFileSync(path)) !== pin) problems.push(`${what}: sha256 of ${path} does not match its pin`);
  };
  for (const f of PINNED_FILES) check(`files[${f}]`, pins.files?.[f], join(root, f));
  for (const k of PINNED_INPUTS) check(`inputs.${k}`, pins.inputs?.[k], inputs[k]);
  return problems;
}

export type ManifestRow = { set: "library" | "mutation" | "real"; entry: string; version: "vulnerable" | "fixed"; where: string; sha256: string };
/** the source manifest: every source file a set's entries name, by store path and sha256 (built from entries only, no cell read) */
export function buildManifest(sets: Record<ManifestRow["set"], { entries: readonly Entry[]; store: string }>): ManifestRow[] {
  const rows: ManifestRow[] = [];
  for (const [set, { entries, store }] of Object.entries(sets) as Array<[ManifestRow["set"], { entries: readonly Entry[]; store: string }]>)
    for (const e of entries) for (const version of ["vulnerable", "fixed"] as const) {
      const w = e.parts?.[version === "vulnerable" ? "vulnerable_code" : "fixed_code"]?.where; if (!w) continue;
      const p = join(store, w); if (!existsSync(p)) continue;
      rows.push({ set, entry: e.id, version, where: w, sha256: sha(readFileSync(p)) });
    }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ROOT = resolve(new URL("../..", import.meta.url).pathname);
  const arg = (k: string) => { const i = process.argv.indexOf(k); if (i < 0) throw new Error(`missing ${k}`); return process.argv[i + 1]!; };
  const loadJ = <T>(p: string) => JSON.parse(readFileSync(p, "utf8")) as T;
  const entriesOf = (p: string) => loadJ<{ entries: Entry[] }>(p).entries;
  const cellsOf = (p: string) => { const j = loadJ<{ cells?: Cell[] } | Cell[]>(p); return Array.isArray(j) ? j : j.cells!; };
  const stores = { library: resolve(arg("--library-store")), mutation: resolve(arg("--mutation-store")), real: resolve(arg("--real-store")) };
  const paths: Record<InputName, string> = {
    library_cells: resolve(arg("--library")), library_entries: join(ROOT, "library/records/entries.json"),
    mutation_cells: resolve(arg("--mutation")), mutation_entries: resolve(arg("--mutation-entries")),
    real_cells: join(ROOT, "eval/brief/P1-dev-pairs/cells.json"), real_entries: join(ROOT, "eval/brief/P1-dev-pairs/entries.json"),
    real_misses: join(ROOT, "eval/brief/P2-misses/misses.json"), source_manifest: join(ROOT, "eval/brief/B9/step3-dev-sources.json"),
  };
  if (process.argv.includes("--manifest")) { // writes the source manifest from the entries only (no cell, no finding, no rule run)
    const m = buildManifest({ library: { entries: entriesOf(paths.library_entries), store: stores.library }, mutation: { entries: entriesOf(paths.mutation_entries), store: stores.mutation }, real: { entries: entriesOf(paths.real_entries), store: stores.real } });
    writeFileSync(paths.source_manifest, `${JSON.stringify({ schema: "agentsmith-b9-step3-sources/1", note: "sha256 of every source file the entries name; built from entries only", rows: m }, null, 1)}\n`);
    process.stdout.write(`[rb-sink] manifest: ${m.length} source files\n`); process.exit(0);
  }
  const problems = pinProblems(ROOT, paths);
  if (problems.length) { process.stderr.write(`[rb-sink] refused: the plan pins do not hold:\n${problems.map((p) => `  ${p}\n`).join("")}`); process.exit(2); }
  const manifest = new Map(loadJ<{ rows: ManifestRow[] }>(paths.source_manifest).rows.map((r) => [`${r.set}|${r.entry}|${r.version}`, r]));
  const setDefs = {
    library: { cells: cellsOf(paths.library_cells), entries: entriesOf(paths.library_entries) },
    mutation: { cells: cellsOf(paths.mutation_cells), entries: entriesOf(paths.mutation_entries) },
    real: { cells: cellsOf(paths.real_cells), entries: entriesOf(paths.real_entries) },
  } as const;
  const results: Record<string, { metrics: SetMetrics; criteria: ReturnType<typeof criteria> }> = {}; const allMarks: Record<string, Map<string, FileReport>> = {};
  for (const [set, { cells, entries }] of Object.entries(setDefs) as Array<[keyof typeof setDefs, (typeof setDefs)[keyof typeof setDefs]]>) {
    const ids = new Set(entries.map((e) => e.id)); const marks = new Map<string, FileReport>();
    for (const c of cells) {
      if (!ran(c) || !ids.has(c.entry)) continue; // R15: only versions where Slither ran
      const row = manifest.get(`${set}|${c.entry}|${c.version}`); if (!row) continue;
      const buf = readFileSync(join(stores[set], row.where));
      if (sha(buf) !== row.sha256) throw new Error(`source sha256 does not match the pinned manifest: ${set} ${c.entry} ${c.version}`);
      marks.set(key(c.entry, c.version), rbSink(buf.toString("utf8"), row.where));
    }
    allMarks[set] = marks; const metrics = measureSet(cells, entries, marks); results[set] = { metrics, criteria: criteria(metrics) };
  }
  const misses = missesMoved(setDefs.real.cells, loadJ<{ misses: Miss[] }>(paths.real_misses).misses, allMarks.real!);
  const out = resolve(ROOT, process.argv.includes("--out") ? arg("--out") : "eval/brief/B9");
  const result = {
    schema: "agentsmith-b9-step3-dev/1", rule: RULE, plan: "eval/brief/B9/step3-dev-plan.md", data_kind: "dev", heldout: false,
    status: "development data only, already seen: a gain here is not evidence; it only decides whether the rule is worth a sealed grade (the lead's approval)",
    inputs: Object.fromEntries(Object.entries(paths).map(([k, p]) => [k, sha(readFileSync(p))])),
    sets: results, real_misses: misses,
    overall: { primary_set: "library", verdict: results.library!.criteria.verdict, noisy: Object.values(results).some((r) => r.criteria.noisy),
      adoptable: false, why: "development data: no verdict here adopts anything; a sealed grade needs the lead's approval" },
  };
  mkdirSync(out, { recursive: true }); writeFileSync(join(out, "step3-dev-result.json"), `${JSON.stringify(result, null, 1)}\n`);
  for (const [s, r] of Object.entries(results)) {
    const p = r.metrics.precision;
    process.stdout.write(`[rb-sink] ${s}: incumbent ${p.incumbent.of_class}/${p.incumbent.marked}, candidate ${p.candidate.of_class}/${p.candidate.marked}; recall ${r.metrics.recall.incumbent.detected} -> ${r.metrics.recall.candidate.detected} of ${r.metrics.recall.candidate.labelled}; verdict ${r.criteria.verdict}\n`);
  }
  process.stdout.write(`[rb-sink] real misses moved ${misses.changed}/${misses.n}\n`);
}
