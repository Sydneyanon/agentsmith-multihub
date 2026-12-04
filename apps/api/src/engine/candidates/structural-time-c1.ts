import { createHash } from "node:crypto";
import { parseSolidity, type Expr, type FunctionDef, type Stmt } from "../../analysis/solidity/parser.js";

/**
 * Candidate structural rule `structural-time/c1` (time manipulation, SWC-116). A CANDIDATE only: the active structural analyzer
 * (analysis/solidity/specialists.ts) is not changed and never calls this. Promotion is the owner's decision alone.
 *
 * Definition (written from SWC-116 before any evaluation material was read): a finding is raised when, inside a function that can change
 * state and that anyone can call, the block timestamp (`block.timestamp`, or `now` when not shadowed; also a local variable assigned
 * directly from one) is used
 *   (a) in an exact-time test: an `==` comparison, or
 *   (b) as a source of chance: a `%` operation,
 * where the expression is a condition (`if`, loop, ternary, `require`/`assert` argument) or decides a value (assigned, returned, indexed).
 *
 * Deliberately NOT raised: deadline checks with `<`, `<=`, `>`, `>=` (the accepted 15-second tolerance practice), timestamps that are only
 * read or stored, and `view`/`pure` functions (they cannot move value or change state). These limits are part of the candidate; a miss on
 * them is a recorded limitation, not a bug in the rule.
 */
export const STRUCTURAL_TIME_C1 = { id: "structural-time/c1", class: "time-manipulation", swc: "SWC-116" } as const;

export interface TimeFinding { contract: string; function: string; file: string; line: number; kind: "exact-time" | "time-as-chance"; detail: string }

const REACHABLE = new Set(["public", "external", ""]);

function isTimestamp(e: Expr, shadow: ReadonlySet<string>, tainted: ReadonlySet<string>): boolean {
  if (e.k === "member" && e.name === "timestamp" && e.obj.k === "id" && e.obj.name === "block") return true;
  if (e.k === "id" && e.name === "now" && !shadow.has("now")) return true;
  if (e.k === "id" && tainted.has(e.name)) return true;
  return false;
}
function mentions(e: Expr | null | undefined, p: (x: Expr) => boolean): boolean {
  if (!e) return false;
  if (p(e)) return true;
  switch (e.k) {
    case "member": return mentions(e.obj, p);
    case "index": return mentions(e.obj, p) || mentions(e.idx, p);
    case "call": return mentions(e.fn, p) || e.args.some((a) => mentions(a, p)) || Object.values(e.opts).some((a) => mentions(a, p));
    case "unary": case "update": case "delete": return mentions(e.e, p);
    case "binary": case "assign": return mentions(e.l, p) || mentions(e.r, p);
    case "ternary": return mentions(e.c, p) || mentions(e.a, p) || mentions(e.b, p);
    case "tuple": return e.items.some((a) => mentions(a, p));
    case "new": return e.args.some((a) => mentions(a, p));
    default: return false;
  }
}
/** every binary sub-expression whose operator is `==` or `%` with a timestamp on either side */
function risky(e: Expr | null | undefined, ts: (x: Expr) => boolean, out: Array<{ line: number; kind: TimeFinding["kind"]; op: string }>): void {
  if (!e) return;
  if (e.k === "binary" && (e.op === "==" || e.op === "%") && (mentions(e.l, ts) || mentions(e.r, ts))) out.push({ line: e.line, kind: e.op === "%" ? "time-as-chance" : "exact-time", op: e.op });
  switch (e.k) {
    case "member": risky(e.obj, ts, out); break; case "index": risky(e.obj, ts, out); risky(e.idx, ts, out); break;
    case "call": risky(e.fn, ts, out); e.args.forEach((a) => risky(a, ts, out)); Object.values(e.opts).forEach((a) => risky(a, ts, out)); break;
    case "unary": case "update": case "delete": risky(e.e, ts, out); break;
    case "binary": case "assign": risky(e.l, ts, out); risky(e.r, ts, out); break;
    case "ternary": risky(e.c, ts, out); risky(e.a, ts, out); risky(e.b, ts, out); break;
    case "tuple": e.items.forEach((a) => risky(a, ts, out)); break;
    case "new": e.args.forEach((a) => risky(a, ts, out)); break;
  }
}

function scanFunction(fn: FunctionDef): TimeFinding[] {
  if (!fn.body || fn.kind === "modifier" || fn.kind === "constructor") return [];
  if (fn.mutability === "view" || fn.mutability === "pure" || fn.mutability === "constant") return [];
  const reachable = fn.kind === "fallback" || fn.kind === "receive" || REACHABLE.has(fn.visibility);
  if (!reachable) return [];
  const shadow = new Set(fn.params.map((p) => p.name ?? "").filter(Boolean));
  const tainted = new Set<string>();
  const ts = (x: Expr) => isTimestamp(x, shadow, tainted);
  const hits: Array<{ line: number; kind: TimeFinding["kind"]; op: string }> = [];
  const walk = (stmts: Stmt[]): void => {
    for (const s of stmts) {
      switch (s.k) {
        case "decl":
          for (const n of s.names) if (n === "now") shadow.add("now");
          if (s.init && s.names.length === 1 && s.names[0] && ts(s.init)) tainted.add(s.names[0]);
          risky(s.init, ts, hits); break;
        case "expr":
          if (s.e.k === "assign" && s.e.op === "=" && s.e.l.k === "id" && ts(s.e.r)) tainted.add(s.e.l.name);
          risky(s.e, ts, hits); break;
        case "if": risky(s.cond, ts, hits); walk(s.then); walk(s.els); break;
        case "loop": risky(s.cond, ts, hits); walk(s.body); break;
        case "block": walk(s.body); break;
        case "return": risky(s.e, ts, hits); break;
        case "try": risky(s.call, ts, hits); walk(s.body); s.catches.forEach(walk); break;
        default: break;
      }
    }
  };
  walk(fn.body);
  const seen = new Set<string>();
  return hits.filter((h) => { const k = `${h.line}:${h.kind}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((h) => ({ contract: fn.contract, function: fn.name || fn.kind, file: fn.file, line: h.line, kind: h.kind,
      detail: h.kind === "exact-time" ? "block timestamp compared with == in a state-changing, externally callable function" : "block timestamp used with % (a source of chance) in a state-changing, externally callable function" }));
}

/** Runs the candidate over a set of sources. Never throws on a parse problem: unparseable files are reported, not guessed. */
export function structuralTimeC1(sources: ReadonlyArray<{ path: string; text: string }>): { findings: TimeFinding[]; problems: string[] } {
  const findings: TimeFinding[] = []; const problems: string[] = [];
  for (const s of sources) {
    let parsed;
    try { parsed = parseSolidity(s.path, s.text); } catch (e) { problems.push(`${s.path}: ${(e as Error).message.slice(0, 120)}`); continue; }
    problems.push(...parsed.problems.map((p) => `${s.path}: ${p}`));
    for (const c of parsed.contracts) for (const fn of c.functions) findings.push(...scanFunction(fn));
  }
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.kind.localeCompare(b.kind));
  return { findings, problems };
}

/** sha256 of this module's rule text, recorded in the preregistration (computed by the freeze script from the file bytes). */
export const sha256Of = (text: string): string => createHash("sha256").update(text).digest("hex");
