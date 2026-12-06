/**
 * RE-PRECISION candidate `re-precision/1` (eval/brief/RE-PRECISION/prereg.md). DEVELOPMENT CANDIDATE ONLY: nothing in the live engines,
 * the class map (`library/classes.ts`, `engine/capabilities.ts`) or the Structural specialists reads this file. It is a deterministic
 * FILTER over the incumbent engines' own reentrancy output: it can only remove a reentrancy flag, never add one.
 *
 * Slither part. A Slither detection counts for the library class `reentrancy` only if
 *  S1. its detector is `reentrancy-eth` or `reentrancy-no-eth` (Slither's high/medium-impact reentrancy detectors: a state variable is
 *      written after the external call and read elsewhere). `reentrancy-benign`, `reentrancy-events` and `reentrancy-unlimited-gas`
 *      (Slither's own low/informational variants) no longer count; and
 *  S2. the function Slither names is not lock-protected: every definition of it found in the snapshot (same contract and name) has a
 *      mutex engaged before its first external call: a guard that reads a state variable V followed by a write to V. This is the same
 *      lock rule the Structural reentrancy specialist uses (specialists.ts `reentrancy`). A function that is not found, or whose trace
 *      has no external call, is NOT judged locked (the detection is kept).
 *
 * Structural part. A Structural reentrancy finding counts only if the call it names can hand control to its receiver:
 *  T1. a typed member call (`x.f(...)`, not a low-level call) whose receiver has a known type that is not an address or a contract
 *      (an elementary value type, an array, or a struct declared in the snapshot) is a `using L for T` library call: dropped;
 *  T2. a typed member call whose receiver type is unknown, and whose member name is declared as a function only in libraries of the
 *      snapshot (no contract, abstract contract or interface declares a function of that name), is a library-attached call: dropped.
 *  Low-level calls (`call`, `send`, `transfer`) and calls on address or contract receivers are always kept. A finding whose call event
 *  cannot be found again is kept.
 */
import { ProgramIndex } from "./index.js";
import type { FunctionDef } from "./parser.js";
import { Analyzer } from "./specialists.js";
import type { Ev } from "./trace.js";

export const CANDIDATE_ID = "re-precision/1";
export const SLITHER_RE_COUNTING: readonly string[] = ["reentrancy-eth", "reentrancy-no-eth"];
const ELEMENTARY_NON_ADDRESS = /^(bool|string|byte|bytes\d*|u?int\d*)$/;

type Call = Extract<Ev, { k: "call" }>;
export type SlitherDetectionIn = { check: string; bugClass: string | null; elements: Array<{ type: string; name: string; contract: string | null }> };
export type StructuralFindingIn = { class: string; contract: string; function: string; detail: Record<string, unknown> };
export type Verdict = { keep: boolean; reason: string };

/** every function definition the analysis can reach under (contract, name): declared ones and deployed (inherited) copies */
function definitions(ix: ProgramIndex, contract: string, name: string): FunctionDef[] {
  const out: FunctionDef[] = []; const seen = new Set<string>();
  const add = (f: FunctionDef) => { const k = `${f.file}:${f.startLine}:${f.name}@${f.contract}`; if (!seen.has(k)) { seen.add(k); out.push(f); } };
  for (const c of ix.contracts.values()) {
    for (const f of c.functions) if (f.contract === contract && f.name === name && f.body) add(f);
    if (c.kind === "contract") for (const f of ix.deployedEntryPoints(c.name)) if (f.contract === contract && f.name === name) add(f);
  }
  return out;
}

/** the Structural specialist's lock rule, evaluated before the FIRST external call of the trace; null when the trace has no call */
export function lockedBeforeFirstCall(events: readonly Ev[]): boolean | null {
  const i = events.findIndex((e) => e.k === "call" && e.low !== "staticcall");
  if (i < 0) return null;
  for (let a = 0; a < i; a++) { const g = events[a]!; if (g.k !== "guard") continue; for (let b = a + 1; b < i; b++) { const w = events[b]!; if (w.k === "write" && g.reads.includes(w.variable)) return true; } }
  return false;
}

export class RePrecision {
  private readonly ix: ProgramIndex; private readonly an: Analyzer;
  private readonly libOnly = new Set<string>();
  constructor(sources: ReadonlyArray<{ path: string; text: string }>) {
    this.ix = new ProgramIndex(sources); this.an = new Analyzer(this.ix);
    const inLib = new Set<string>(); const inOther = new Set<string>();
    for (const c of this.ix.contracts.values()) for (const f of c.functions) (c.kind === "library" ? inLib : inOther).add(f.name);
    for (const n of inLib) if (!inOther.has(n)) this.libOnly.add(n);
  }

  /** S2: true only when every definition found is locked before its first external call */
  functionLocked(contract: string, name: string): boolean {
    const defs = definitions(this.ix, contract, name);
    if (!defs.length) return false;
    return defs.every((f) => lockedBeforeFirstCall(this.an.trace(f).events) === true);
  }

  slither(d: SlitherDetectionIn): Verdict {
    if (d.bugClass !== "reentrancy") return { keep: false, reason: "not a reentrancy detection" };
    if (!SLITHER_RE_COUNTING.includes(d.check)) return { keep: false, reason: `S1: ${d.check} does not count` };
    const fn = d.elements.find((e) => e.type === "function");
    if (fn && fn.contract && this.functionLocked(fn.contract, fn.name)) return { keep: false, reason: `S2: ${fn.contract}.${fn.name} holds a lock before its first external call` };
    return { keep: true, reason: fn ? "counts" : "counts (no function element)" };
  }

  /** T1/T2 on one call event */
  callVerdict(c: Call, contract: string): Verdict {
    if (c.low !== null) return { keep: true, reason: `low-level ${c.low}` };
    const callee = c.callee ?? ""; const dot = callee.lastIndexOf(".");
    const recvType = dot >= 0 ? callee.slice(0, dot) : null; const member = dot >= 0 ? callee.slice(dot + 1) : callee;
    if (recvType !== null) {
      if (ELEMENTARY_NON_ADDRESS.test(recvType) || recvType.endsWith("]") || this.ix.isStruct(contract, recvType)) return { keep: false, reason: `T1: receiver of type ${recvType} is not an account (library call ${member})` };
      return { keep: true, reason: `receiver of type ${recvType}` };
    }
    if (member && this.libOnly.has(member)) return { keep: false, reason: `T2: ${member} is declared only in libraries (library-attached call)` };
    return { keep: true, reason: "receiver type unknown, member not library-only" };
  }

  structural(f: StructuralFindingIn): Verdict {
    if (f.class !== "reentrancy") return { keep: false, reason: "not a reentrancy finding" };
    const line = Number(f.detail["callLine"]);
    const calls: Array<{ c: Call; contract: string }> = [];
    for (const def of definitions(this.ix, f.contract, f.function))
      for (const e of this.an.trace(def).events) if (e.k === "call" && e.line === line && e.attackerTarget && (e.low === "call" || e.low === null)) calls.push({ c: e, contract: def.contract });
    if (!calls.length) return { keep: true, reason: "call event not found again (kept)" };
    const vs = calls.map(({ c, contract }) => this.callVerdict(c, contract));
    const kept = vs.find((v) => v.keep);
    return kept ?? vs[0]!;
  }
}
