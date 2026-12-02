import type { ProgramIndex } from "../index.js";
import { exprText, type Expr, type FunctionDef, type Stmt } from "../parser.js";
import { abstain, at, etherSends, isConstant, locateFunction, modelFunctionFact, modelFunctionId, modelState, strip, walk, type ConditionVerdict, type LeadLocator, type ModelInput } from "./common.js";

/**
 * divide-before-multiply: does a product of a truncated quotient sit on a VALUE-CARRYING path, computed from values that vary?
 *
 * The detector's trigger is "a multiplication uses the result of a division". The extra condition tested here:
 *  - supports: for some instance, the operands are not all compile-time constants, the expression is not the round-down idiom
 *    `c * (x / c)` (the same divisor and multiplier: truncating to a multiple of c IS the computed result), and the product flows (directly
 *    or through a local of the function) into an ether amount (send / transfer / call value) or into a state variable that the shared
 *    model marks as a ledger or an aggregate, or that is an ether amount elsewhere in the contract;
 *  - weakens: every instance is constant-only or the round-down idiom, or its product reaches no state, no ether amount and no other
 *    call (an unused local or an old-style event argument);
 *  - abstains: a product reaches a sink whose value role this rule does not decide (another state variable, a return value, an argument
 *    of another call, a condition), or the function is not found.
 */
export const DIVIDE_BEFORE_MULTIPLY_CONDITION = "a product of a truncated quotient of varying values (not constants, not the round-down idiom c*(x/c)) flows into an ether amount or a ledger/aggregate state variable";

type Instance = { line: number; text: string; div: Expr & { k: "binary" }; other: Expr; stmt: Stmt };
type Sink = { kind: "consequence" | "none" | "undecided"; text: string; at: string };

function instances(fn: FunctionDef): Instance[] {
  const out: Instance[] = []; const quot = new Map<string, Expr & { k: "binary" }>();
  const asDiv = (e: Expr): (Expr & { k: "binary" }) | null => { const s = strip(e); if (s.k === "binary" && s.op === "/") return s; if (s.k === "id" && quot.has(s.name)) return quot.get(s.name)!; return null; };
  for (const s of fn.body ?? []) collect(s);
  function collect(s: Stmt): void {
    walk([s], (e, ctx) => {
      if (e.k !== "binary" || e.op !== "*") return;
      const dl = asDiv(e.l); const dr = asDiv(e.r);
      const d = dl ?? dr; if (d) out.push({ line: e.line, text: exprText(e), div: d, other: dl ? e.r : e.l, stmt: ctx.stmt });
    });
    if (s.k === "decl" && s.names.length === 1 && s.names[0] && s.init) { const d = strip(s.init); if (d.k === "binary" && d.op === "/") quot.set(s.names[0], d); }
    if (s.k === "expr" && s.e.k === "assign" && s.e.op === "=" && s.e.l.k === "id") { const d = strip(s.e.r); if (d.k === "binary" && d.op === "/") quot.set(s.e.l.name, d); }
    if (s.k === "if") { s.then.forEach(collect); s.els.forEach(collect); } if (s.k === "loop" || s.k === "block") s.body.forEach(collect);
  }
  return out;
}
const lhsName = (e: Expr): string | null => { let t = strip(e); while (t.k === "index") t = strip(t.obj); return t.k === "id" ? t.name : null; };

export function validateDivideBeforeMultiply(ix: ProgramIndex, model: ModelInput, lead: LeadLocator): ConditionVerdict {
  const fn = locateFunction(ix, lead);
  if (!fn?.body) return abstain(`the function ${lead.contract}.${lead.function || `(at line ${lead.line})`} is not found (or is ambiguous) in the re-parsed sources`);
  const id = modelFunctionId(lead.contract, fn);
  const found = instances(fn);
  if (!found.length) return abstain(`no multiplication of a quotient is found in ${id} by this method`);
  const state = modelState(model);
  const valueRole = (v: string): string | null => { const r = state?.variables.find((x) => x.component === lead.contract && x.variable === v)?.roles.find((x) => /^(ledger|aggregate)\b/.test(x)); return r ?? null; };
  const lin = ix.linearize(lead.contract).flatMap((c) => c.functions).filter((f) => f.body).map((f) => ({ ...f, contract: lead.contract }));
  const amountsElsewhere = (v: string): string | null => { for (const f of lin) for (const s of etherSends(ix, f).sends) if (s.amount && lhsName(s.amount) === v) return at(f, s.line); return null; };
  const sends = etherSends(ix, fn).sends;
  const sinks: Sink[] = [];
  for (const i of found) {
    const where = at(fn, i.line); const show = `\`${i.text.slice(0, 120)}\``;
    if (isConstant(ix, fn, i.div.l) && isConstant(ix, fn, i.div.r) && isConstant(ix, fn, i.other)) { sinks.push({ kind: "none", text: `${show} is computed from constants only`, at: where }); continue; }
    if (exprText(strip(i.div.r)) === exprText(strip(i.other))) { sinks.push({ kind: "none", text: `${show} is the round-down idiom c * (x / c) with c = ${exprText(strip(i.other))}: truncating to a multiple of c is the computed result, not a lost precision`, at: where }); continue; }
    // where the product goes: the statement that contains it, then (for a local) every later use of that local
    const flows: string[] = []; const s = i.stmt;
    if (s.k === "decl" && s.names[0]) flows.push(s.names[0]);
    const direct: Array<{ kind: Sink["kind"]; text: string }> = [];
    const classifyAssign = (target: Expr, via: string) => {
      const v = lhsName(target); if (!v) return direct.push({ kind: "undecided", text: `${via} is stored into ${exprText(target)}` });
      if (fn.params.some((p) => p.name === v) || !ix.stateVar(lead.contract, v)) { flows.push(v); return; }
      const role = valueRole(v); const amt = amountsElsewhere(v);
      if (role || amt) direct.push({ kind: "consequence", text: `${via} is written to the state variable ${v} (${role ? `model role ${role}` : `an ether amount at ${amt}`})` });
      else direct.push({ kind: "undecided", text: `${via} is written to the state variable ${v}, which the model does not mark as a ledger or aggregate and which is not an ether amount` });
    };
    if (s.k === "expr" && s.e.k === "assign") classifyAssign(s.e.l, show);
    if (s.k === "return") direct.push({ kind: "undecided", text: `${show} is returned to the caller; its use is not followed` });
    for (const x of sends) if (x.line === i.line) direct.push({ kind: "consequence", text: `${show} is the ether amount of ${x.basis}` });
    // follow the locals the product was assigned to
    const seen = new Set<string>();
    while (flows.length) {
      const v = flows.shift()!; if (seen.has(v)) continue; seen.add(v);
      for (const x of sends) if (x.amount && walkHas(x.amount, v)) direct.push({ kind: "consequence", text: `${show} flows through ${v} into the ether amount of ${x.basis} at ${at(fn, x.line)}` });
      walk(fn.body, (e, ctx) => {
        if (e.k === "assign" && walkHas(e.r, v) && !(lhsName(e.l) === v)) classifyAssign(e.l, `${show} (through ${v}, ${at(fn, e.line)})`);
        if (ctx.condition && e.k === "binary" && ["<", ">", "<=", ">=", "==", "!="].includes(e.op) && walkHas(e, v)) direct.push({ kind: "undecided", text: `${show} (through ${v}) decides ${at(fn, e.line)}` });
        if (e.k === "call" && e.fn.k === "id" && !["require", "assert"].includes(e.fn.name) && !ix.isEvent(fn.contract, e.fn.name) && e.args.some((a) => walkHas(a, v))) direct.push({ kind: "undecided", text: `${show} (through ${v}) is passed to ${e.fn.name}(...) at ${at(fn, e.line)}` });
        if (e.k === "call" && e.fn.k === "member" && !["send", "transfer"].includes(e.fn.name) && e.args.some((a) => walkHas(a, v))) direct.push({ kind: "undecided", text: `${show} (through ${v}) is passed to ${exprText(e.fn)}(...) at ${at(fn, e.line)}` });
      });
      for (const r of fn.body.flatMap(function rs(x: Stmt): Stmt[] { return x.k === "return" ? [x] : x.k === "if" ? [...x.then.flatMap(rs), ...x.els.flatMap(rs)] : x.k === "loop" || x.k === "block" ? x.body.flatMap(rs) : []; })) if (r.k === "return" && r.e && walkHas(r.e, v)) direct.push({ kind: "undecided", text: `${show} (through ${v}) is returned at ${at(fn, r.line)}` });
    }
    if (!direct.length) direct.push({ kind: "none", text: `${show} reaches no state variable, ether amount, return value or other call` });
    for (const d of direct) sinks.push({ ...d, at: where });
  }
  const facts = [...sinks.map((s) => `${s.at} [${s.kind}] ${s.text}`), modelFunctionFact(model, id)];
  const hit = sinks.filter((s) => s.kind === "consequence");
  if (hit.length) return { outcome: "supports", anchors: [...new Set(hit.map((s) => s.at))], reason: hit.map((s) => `${s.at}: ${s.text}`).join("; "), facts };
  const open = sinks.filter((s) => s.kind === "undecided");
  if (open.length) return abstain(open.map((s) => `${s.at}: ${s.text}`).join("; "), facts);
  return { outcome: "weakens", anchors: [...new Set(sinks.map((s) => s.at))], reason: `no instance in ${id} is a varying truncation on a value path: ${sinks.map((s) => `${s.at}: ${s.text}`).join("; ")}`, facts };
}
function walkHas(e: Expr, name: string): boolean { let hit = false; walk([{ k: "expr", e, line: 0 }], (x) => { if (x.k === "id" && x.name === name) hit = true; }); return hit; }
