import type { ProgramIndex } from "../index.js";
import { exprText, type Expr, type FunctionDef } from "../parser.js";
import { abstain, at, etherSends, locateFunction, modelCallers, modelFunctionFact, modelFunctionId, modelPermissions, modifierBodies, stmtsOf, strip, walk, type ConditionVerdict, type LeadLocator, type ModelInput } from "./common.js";

/**
 * uninitialized-state: does the DEFAULT value of a never-written state variable decide something an unprivileged transaction reaches?
 *
 * The detector's trigger is "a state variable is never initialised and is used in this function". The extra condition tested here:
 *  - supports: a state variable the function reads has no writer anywhere in the deployed contract's linearisation (no assignment,
 *    increment, delete, push or pop, no initialiser, no storage reference taken to it, no inline assembly or delegatecall in the contract),
 *    AND it is read in a DECISION (require / assert / if / loop condition / ternary test) of the function or its modifiers, or it is an
 *    ether destination there, AND the function is an entry point or is called (through the model's internal call edges) from one: the
 *    decision is therefore fixed by the default value (zero, false, the zero address) on a path any transaction can reach;
 *  - weakens: every state variable the function reads is written or initialised somewhere (the detector's premise does not hold), or the
 *    function is reachable from no entry point;
 *  - abstains: the never-written variable is only used in arithmetic or passed on (its effect is not decided here), or storage could be
 *    written in a way this method does not see (assembly, delegatecall, a storage reference), or the function is not found.
 */
export const UNINITIALIZED_STATE_CONDITION = "a never-written state variable's default value decides a require/if (or is an ether destination) on a path reachable from an entry point";

const base = (e: Expr): string | null => { let t = strip(e); while (t.k === "index" || (t.k === "member" && t.obj.k !== "id")) t = strip(t.obj); if (t.k === "member" && t.obj.k === "id") t = t.obj; return t.k === "id" ? t.name : null; };

export function validateUninitializedState(ix: ProgramIndex, model: ModelInput, lead: LeadLocator): ConditionVerdict {
  const fn = locateFunction(ix, lead);
  if (!fn?.body) return abstain(`the function ${lead.contract}.${lead.function || `(at line ${lead.line})`} is not found (or is ambiguous) in the re-parsed sources`);
  const perms = modelPermissions(model);
  if (!perms) return abstain("the shared model's actors_permissions section is not computed, so reachability cannot be read");
  const id = modelFunctionId(lead.contract, fn);
  const lin = ix.linearize(lead.contract);
  const all: FunctionDef[] = lin.flatMap((c) => [...c.functions, ...c.modifiers]).filter((f) => f.body).map((f) => ({ ...f, contract: lead.contract }));
  const stateNames = new Set(lin.flatMap((c) => c.stateVars.filter((v) => !v.constant).map((v) => v.name)));
  const bodies = [fn.body, ...modifierBodies(ix, fn)];
  // state variables the function reads (any occurrence that is not only an assignment target)
  const read = new Set<string>();
  for (const b of bodies) walk(b, (e) => { if (e.k === "id" && stateNames.has(e.name) && !fn.params.some((p) => p.name === e.name)) read.add(e.name); });
  if (!read.size) return abstain(`${id} reads no state variable this method recognises`);
  // writers of each state variable in the deployed contract's linearisation
  const written = new Map<string, string>(); const unsure: string[] = [];
  for (const c of lin) for (const v of c.stateVars) if (v.init) written.set(v.name, `${c.file}:${v.line} (initialiser)`);
  for (const f of all) {
    stmtsOf(f.body!, (s) => {
      if (s.k === "asm") unsure.push(`${at(f, s.line)}: inline assembly`);
      if (s.k === "decl" && s.init && s.types.some((t) => !/^(address|bool|string|bytes\d*|u?int\d*)(\s+payable)?$/.test(t.trim()))) { const b = base(s.init); if (b && stateNames.has(b)) unsure.push(`${at(f, s.line)}: a reference to ${b} is taken (${s.types.join(", ")}), through which it may be written`); }
    });
    walk(f.body!, (e) => {
      if (e.k === "assign") { const b = base(e.l); if (b && stateNames.has(b)) written.set(b, written.get(b) ?? at(f, e.line)); }
      if ((e.k === "update" || e.k === "delete")) { const b = base(e.e); if (b && stateNames.has(b)) written.set(b, written.get(b) ?? at(f, e.line)); }
      if (e.k === "call" && e.fn.k === "member" && ["push", "pop"].includes(e.fn.name)) { const b = base(e.fn.obj); if (b && stateNames.has(b)) written.set(b, written.get(b) ?? at(f, e.line)); }
      if (e.k === "call" && e.fn.k === "member" && (e.fn.name === "delegatecall" || e.fn.name === "callcode")) unsure.push(`${at(f, e.line)}: ${exprText(e.fn)}`);
    });
  }
  const never = [...read].filter((v) => !written.has(v)).sort();
  if (!never.length) return { outcome: "weakens", anchors: [...read].map((v) => written.get(v)!.split(" ")[0]!), reason: `every state variable ${id} reads is written or initialised: ${[...read].sort().map((v) => `${v} at ${written.get(v)}`).join("; ")}`, facts: [] };
  if (unsure.length) return abstain(`${never.join(", ")} ha${never.length > 1 ? "ve" : "s"} no writer this method sees, but storage may be written otherwise: ${unsure.slice(0, 4).join("; ")}`);
  // reachability from an entry point, through the model's internal call edges
  const entry = new Set(perms.functions.filter((f) => f.entry_point).map((f) => f.function));
  const reach: string[] = []; const queue = [id]; const seen = new Set<string>(); let via: string | null = null;
  while (queue.length && !via) { const x = queue.shift()!; if (seen.has(x)) continue; seen.add(x); if (entry.has(x)) { via = x; break; } const cs = modelCallers(model, x); if (cs === null) return abstain("the shared model's functions section is not computed, so reachability cannot be read"); for (const c of cs) { queue.push(c); reach.push(`${c} calls ${x}`); } }
  if (!via) return { outcome: "weakens", anchors: [at(fn, fn.startLine)], reason: `${id} is reachable from no entry point of ${lead.contract} through the model's internal call edges, so the default value of ${never.join(", ")} decides nothing a transaction reaches`, facts: [modelFunctionFact(model, id)] };
  const facts = [`never written: ${never.join(", ")}`, `reachable: ${via === id ? `${id} is an entry point` : `${via} (${reach.slice(0, 4).join("; ")})`}`, modelFunctionFact(model, via)];
  const decided: string[] = []; const other: string[] = [];
  const sends = etherSends(ix, fn).sends;
  for (const v of never) {
    let inDecision: number | null = null;
    for (const b of bodies) walk(b, (e, ctx) => { if (ctx.condition && e.k === "id" && e.name === v) inDecision ??= e.line; });
    const dest = sends.find((s) => base(s.target) === v);
    if (inDecision !== null) decided.push(`${v} is never written, and ${at(fn, inDecision)} decides on it, so that decision always sees its default value`);
    else if (dest) decided.push(`${v} is never written and is the ether destination of ${dest.basis} at ${at(fn, dest.line)}: the default is the zero address`);
    else other.push(`${v} is never written but is only used outside decisions in ${id}`);
  }
  if (decided.length) return { outcome: "supports", anchors: decided.map((d) => /(\S+:\d+)/.exec(d)?.[1] ?? at(fn, fn.startLine)), reason: `${decided.join("; ")}; ${via === id ? `${id} is an entry point` : `${id} is reached from the entry point ${via}`}`, facts };
  return abstain(`${other.join("; ")}: the effect of its default value is not decided by this rule`, facts);
}
