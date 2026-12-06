/**
 * RE-PRECISION/2 arms (eval/brief/RE-PRECISION/v2/prereg.md). DEVELOPMENT CANDIDATES ONLY: nothing in the live engines or the class map
 * reads this file. Every arm is a deterministic FILTER over the incumbent engines' reentrancy output: it can remove a flag, never add one.
 * The v1 candidate file (re-precision-candidate.ts, frozen by v1's prereg) is imported, never edited.
 *
 *  - arm `s1`       (Slither): only `reentrancy-eth` and `reentrancy-no-eth` count (v1's S1).
 *  - arm `s1s2`     (Slither): S1, and S2-fixed: a detection is dropped when the function it names is protected by a REENTRANCY GUARD:
 *      (a) a modifier of the function has a known guard name (KNOWN_GUARDS, exact, case-insensitive); or
 *      (b) its trace engages a mutex before its first external call AND releases it after that call: a guard that reads state variable
 *          V, then a write to V before the call, then another write to V after the call (set-and-reset). A flag set once and never
 *          reset (an initializer / initialized flag) is NOT a guard, and no variable whose name contains `init` ever counts.
 *      Every definition found under (contract, name) must be guarded; a function that is not found is not guarded.
 *  - arm `t`        (Structural): v1's T1/T2 (library-attached calls are not external calls to their receiver), unchanged.
 */
import { ProgramIndex } from "./index.js";
import type { FunctionDef } from "./parser.js";
import { Analyzer } from "./specialists.js";
import type { Ev } from "./trace.js";
import { RePrecision, SLITHER_RE_COUNTING, type SlitherDetectionIn, type StructuralFindingIn, type Verdict } from "./re-precision-candidate.js";

export const ARMS = ["s1", "s1s2", "t"] as const;
export type Arm = (typeof ARMS)[number];
export const ARM_ENGINE: Readonly<Record<Arm, "slither" | "structural">> = { s1: "slither", s1s2: "slither", t: "structural" };
export const KNOWN_GUARDS: readonly string[] = ["nonreentrant", "noreentrancy", "noreentrant", "reentrancyguard", "lock", "_lock_", "mutex", "nonreentrantview"];
const INIT_VAR = /init/i;

function definitions(ix: ProgramIndex, contract: string, name: string): FunctionDef[] {
  const out: FunctionDef[] = []; const seen = new Set<string>();
  const add = (f: FunctionDef) => { const k = `${f.file}:${f.startLine}:${f.name}@${f.contract}`; if (!seen.has(k)) { seen.add(k); out.push(f); } };
  for (const c of ix.contracts.values()) {
    for (const f of c.functions) if (f.contract === contract && f.name === name && f.body) add(f);
    if (c.kind === "contract") for (const f of ix.deployedEntryPoints(c.name)) if (f.contract === contract && f.name === name) add(f);
  }
  return out;
}

/** (b): set before the first external call, reset after it; never a variable whose name contains `init` */
export function setAndReset(events: readonly Ev[]): string | null {
  const i = events.findIndex((e) => e.k === "call" && e.low !== "staticcall");
  if (i < 0) return null;
  for (let a = 0; a < i; a++) {
    const g = events[a]!; if (g.k !== "guard") continue;
    for (let b = a + 1; b < i; b++) {
      const w = events[b]!; if (w.k !== "write" || !g.reads.includes(w.variable) || INIT_VAR.test(w.variable)) continue;
      if (events.slice(i + 1).some((r) => r.k === "write" && r.variable === w.variable)) return w.variable;
    }
  }
  return null;
}

export class RePrecisionV2 {
  private readonly ix: ProgramIndex; private readonly an: Analyzer; private readonly v1: RePrecision;
  constructor(sources: ReadonlyArray<{ path: string; text: string }>) { this.ix = new ProgramIndex(sources); this.an = new Analyzer(this.ix); this.v1 = new RePrecision(sources); }

  guardOf(contract: string, name: string): string | null {
    const defs = definitions(this.ix, contract, name);
    if (!defs.length) return null;
    const why = defs.map((f) => {
      const m = f.modifiers.find((x) => KNOWN_GUARDS.includes(x.name.toLowerCase()));
      if (m) return `modifier ${m.name}`;
      const v = setAndReset(this.an.trace(f).events);
      return v ? `mutex ${v} set before and reset after the call` : null;
    });
    return why.every((w) => w !== null) ? why[0]! : null;
  }

  slither(arm: "s1" | "s1s2", d: SlitherDetectionIn): Verdict {
    if (d.bugClass !== "reentrancy") return { keep: false, reason: "not a reentrancy detection" };
    if (!SLITHER_RE_COUNTING.includes(d.check)) return { keep: false, reason: `S1: ${d.check} does not count` };
    if (arm === "s1") return { keep: true, reason: "counts" };
    const fn = d.elements.find((e) => e.type === "function");
    const g = fn && fn.contract ? this.guardOf(fn.contract, fn.name) : null;
    return g ? { keep: false, reason: `S2-fixed: ${fn!.contract}.${fn!.name}: ${g}` } : { keep: true, reason: "counts" };
  }

  structural(f: StructuralFindingIn): Verdict { return this.v1.structural(f); }
}
