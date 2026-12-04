import { parseSolidity, type ContractDef, type Expr, type FunctionDef, type Stmt } from "../../analysis/solidity/parser.js";

/**
 * Candidate structural rule `liveness/unbounded-loop/c1` (denial of service through the block gas limit, SWC-128). A CANDIDATE only: the
 * active structural analyzer (analysis/solidity/specialists.ts) does not model liveness, is not changed and never calls this. Promotion is
 * the owner's decision alone.
 *
 * Definition (written from SWC-128 before the development examples were studied; only their function names had been seen):
 * a finding is raised on a loop (`for`, `while`, `do`) whose iteration count is set by contract STORAGE that grows over time, i.e. the loop
 * condition compares against
 *   (a) the `.length` of a dynamic array held in storage (a state variable, a mapping entry or struct field reached from one, or a local
 *       `storage` reference to one), or
 *   (b) a non-constant integer state variable (a counter such as `totalUsers`, `nextId`, `stakers`).
 * A local that caches such a bound (`uint256 n = pool.length;`) carries it, and `x.length()` on a set held in storage counts as (a).
 * Loops bounded by a constant or literal, by a function parameter, or by the length of a memory/calldata array are NOT raised: the caller
 * chooses that bound, so no other user can grow it. `view`/`pure` functions ARE included, because other contracts and on-chain callers
 * depend on them too; the finding says so. Constructors and loops whose body only reads are included as well (a read still costs gas).
 *
 * Deliberately NOT raised (recorded limits, not bugs): loops whose bound comes through an internal call or a returned value, recursion,
 * loops over a fixed-size storage array (`T[10]`), and loops that break early on a condition the rule cannot see.
 */
export const UNBOUNDED_LOOP_C1 = { id: "liveness/unbounded-loop/c1", class: "liveness", swc: "SWC-128" } as const;

export interface LoopFinding { contract: string; function: string; file: string; line: number; bound: "storage-array-length" | "storage-counter"; detail: string; view: boolean }

/** the parser keeps the token spacing of a type (`address [ ]`), so types are compared without spaces */
const norm = (type: string) => type.replace(/\s+/g, "");
const isDynArray = (type: string) => /\[\]$/.test(norm(type));
const isMapping = (type: string) => norm(type).startsWith("mapping");
const isInt = (type: string) => /^u?int\d*$/.test(norm(type));

interface Scope { stateArrays: Set<string>; stateMaps: Set<string>; stateStructish: Set<string>; stateCounters: Set<string>; storageLocals: Set<string>; shadow: Set<string>; cached: Map<string, LoopFinding["bound"]> }

/** the root identifier of a member/index chain (`a.b[i].c` -> `a`) */
function root(e: Expr): string | null {
  if (e.k === "id") return e.name;
  if (e.k === "member" || e.k === "index") return root(e.obj);
  return null;
}

/** true when `e` reads storage that can grow: `<storage dyn array>.length` or a counter state variable */
function storageBound(e: Expr, sc: Scope): LoopFinding["bound"] | null {
  if (e.k === "member" && e.name === "length") {
    const obj = e.obj; const r = root(obj);
    if (!r || sc.shadow.has(r)) return null;
    if (obj.k === "id") return sc.stateArrays.has(r) || sc.storageLocals.has(r) ? "storage-array-length" : null;
    // a mapping entry or struct field reached from storage: `holders[x].length`, `pool.stakers.length`, `s.list.length`
    if (sc.stateMaps.has(r) || sc.stateArrays.has(r) || sc.stateStructish.has(r) || sc.storageLocals.has(r)) return "storage-array-length";
    return null;
  }
  if (e.k === "id" && sc.cached.has(e.name)) return sc.cached.get(e.name)!;
  if (e.k === "id" && sc.stateCounters.has(e.name) && !sc.shadow.has(e.name)) return "storage-counter";
  // a set held in storage (`holders.length()`, OpenZeppelin EnumerableSet and similar)
  if (e.k === "call" && e.args.length === 0 && e.fn.k === "member" && e.fn.name === "length") {
    const r = root(e.fn.obj);
    if (r && !sc.shadow.has(r) && (sc.stateStructish.has(r) || sc.stateMaps.has(r) || sc.storageLocals.has(r))) return "storage-array-length";
  }
  return null;
}

/** the comparison operands of a loop condition: `i < X`, `X > i`, `i <= X`, `i != X`, joined by && / || */
function bounds(cond: Expr | null, sc: Scope): Array<LoopFinding["bound"]> {
  if (!cond) return [];
  if (cond.k === "binary" && (cond.op === "&&" || cond.op === "||")) return [...bounds(cond.l, sc), ...bounds(cond.r, sc)];
  if (cond.k === "binary" && ["<", "<=", ">", ">=", "!="].includes(cond.op)) {
    const out: Array<LoopFinding["bound"]> = [];
    for (const side of [cond.l, cond.r]) { const b = storageBound(side, sc) ?? arith(side, sc); if (b) out.push(b); }
    return out;
  }
  return [];
}
/** `arr.length - 1`, `count + 1`: arithmetic directly on a storage bound still is that bound */
function arith(e: Expr, sc: Scope): LoopFinding["bound"] | null {
  if (e.k === "binary" && ["+", "-"].includes(e.op)) return storageBound(e.l, sc) ?? storageBound(e.r, sc) ?? arith(e.l, sc) ?? arith(e.r, sc);
  return null;
}

function scanFunction(fn: FunctionDef, base: Omit<Scope, "storageLocals" | "shadow" | "cached">): LoopFinding[] {
  if (!fn.body || fn.kind === "modifier") return [];
  const sc: Scope = { ...base, storageLocals: new Set(), shadow: new Set(fn.params.map((p) => p.name ?? "").filter(Boolean)), cached: new Map() };
  // a storage-pointer parameter (internal functions: `Pool storage p`) points into storage
  for (const p of fn.params) if (p.name && p.location === "storage") { sc.shadow.delete(p.name); sc.storageLocals.add(p.name); }
  const view = fn.mutability === "view" || fn.mutability === "pure" || fn.mutability === "constant";
  const out: LoopFinding[] = [];
  const walk = (stmts: Stmt[]): void => {
    for (const s of stmts) {
      switch (s.k) {
        case "decl":
          // `X storage l = ...` makes l a storage reference; any other local shadows a state name
          s.names.forEach((n, i) => {
            if (!n) return; const t = s.types[i] ?? "";
            if (/\bstorage\b/.test(t)) { sc.storageLocals.add(n); sc.shadow.delete(n); } else sc.shadow.add(n);
          });
          // a local that caches a storage bound (`uint256 length = poolInfo.length;`) carries that bound
          if (s.names.length === 1 && s.names[0] && s.init) { const b = storageBound(s.init, sc) ?? arith(s.init, sc); if (b) sc.cached.set(s.names[0], b); }
          break;
        case "expr":
          if (s.e.k === "assign" && s.e.op === "=" && s.e.l.k === "id") {
            const b = storageBound(s.e.r, sc) ?? arith(s.e.r, sc);
            if (b) sc.cached.set(s.e.l.name, b); else sc.cached.delete(s.e.l.name);
          }
          break;
        case "if": walk(s.then); walk(s.els); break;
        case "loop": {
          const bs = bounds(s.cond, sc);
          if (bs.length) {
            const bound = bs.includes("storage-array-length") ? "storage-array-length" : "storage-counter";
            out.push({ contract: fn.contract, function: fn.name || fn.kind, file: fn.file, line: s.line, bound, view,
              detail: `loop bounded by ${bound === "storage-array-length" ? "the length of a storage array" : "a storage counter"} that grows over time; enough entries make ${view ? "this read (and every caller that depends on it)" : "this call"} exceed the block gas limit` });
          }
          walk(s.body); break;
        }
        case "block": walk(s.body); break;
        case "try": walk(s.body); s.catches.forEach(walk); break;
        default: break;
      }
    }
  };
  walk(fn.body);
  return out;
}

/** state variables of a contract and of its bases found in the same compilation unit */
function stateScope(c: ContractDef, all: ReadonlyMap<string, ContractDef>): Omit<Scope, "storageLocals" | "shadow" | "cached"> {
  const sc = { stateArrays: new Set<string>(), stateMaps: new Set<string>(), stateStructish: new Set<string>(), stateCounters: new Set<string>() };
  const seen = new Set<string>(); const visit = (x: ContractDef | undefined) => {
    if (!x || seen.has(x.name)) return; seen.add(x.name);
    const structs = new Set(x.structs);
    for (const v of x.stateVars) {
      if (v.constant) continue;
      if (isMapping(v.type)) sc.stateMaps.add(v.name);
      else if (isDynArray(v.type)) sc.stateArrays.add(v.name);
      else if (isInt(v.type)) { if (!v.immutable) sc.stateCounters.add(v.name); }
      else if (/^[A-Z]/.test(v.type.trim()) || structs.has(v.type.trim())) sc.stateStructish.add(v.name);
    }
    for (const b of x.bases) visit(all.get(b));
  };
  visit(c);
  return sc;
}

/** Runs the candidate over a set of sources (one compilation unit). Never throws on a parse problem: unparseable files are reported. */
export function unboundedLoopC1(sources: ReadonlyArray<{ path: string; text: string }>): { findings: LoopFinding[]; problems: string[] } {
  const findings: LoopFinding[] = []; const problems: string[] = []; const contracts: ContractDef[] = [];
  for (const s of sources) {
    try { const p = parseSolidity(s.path, s.text); problems.push(...p.problems.map((x) => `${s.path}: ${x}`)); contracts.push(...p.contracts); }
    catch (e) { problems.push(`${s.path}: ${(e as Error).message.slice(0, 120)}`); }
  }
  const byName = new Map(contracts.map((c) => [c.name, c] as const));
  for (const c of contracts) {
    if (c.kind === "interface") continue;
    const sc = stateScope(c, byName);
    for (const fn of c.functions) findings.push(...scanFunction(fn, sc));
  }
  const seen = new Set<string>();
  return { findings: findings.filter((f) => { const k = `${f.file}:${f.line}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line), problems };
}
