import type { ProgramIndex } from "../index.js";
import { exprText, type Expr, type FunctionDef, type Stmt } from "../parser.js";
import type { SharedProtocolModel } from "../shared-model.js";

/**
 * Shared helpers of the CONDITION VALIDATORS (validators/*.ts). Everything here is a pure function of the re-parsed sealed sources (the
 * ProgramIndex) and the shared protocol model read by hash; nothing is executed, nothing is guessed. A helper that cannot decide returns
 * `null` (or an explicit "unknown"), and the validator then ABSTAINS with that reason.
 *
 * The file's text is part of every condition validator's rule hash (validators/index.ts): a change here changes every validator's
 * identity.
 */
export type ModelInput = { sha256: string; doc: SharedProtocolModel };
export type ConditionOutcome = "supports" | "weakens" | "inconclusive";
/** a validator's result: the outcome, the precise reason, the extra condition it tested, and the source anchors (file:line) it rests on */
export type ConditionVerdict = { outcome: ConditionOutcome; reason: string; anchors: string[]; facts: string[] };
export type LeadLocator = { class: string; contract: string; function: string; file: string; line: number };

export const abstain = (reason: string, facts: string[] = []): ConditionVerdict => ({ outcome: "inconclusive", reason, anchors: [], facts });
export const at = (fn: { file: string }, line: number): string => `${fn.file}:${line}`;

// -------------------------------------------------------------------------------------------- locating the lead's function
/**
 * The function a lead names, found by this method (never by the producer's statement pointers): by name in the contract's linearisation,
 * disambiguated by the anchor line; or, when the lead names no function (a contract-level anchor such as a parameter declaration), the
 * function of the contract's linearisation whose text contains the anchor line. Null when it is not found or is ambiguous.
 */
export function locateFunction(ix: ProgramIndex, l: LeadLocator): FunctionDef | null {
  const lin = ix.linearize(l.contract);
  const all = lin.flatMap((c) => c.functions);
  const containing = (fs: FunctionDef[]) => fs.filter((f) => f.file === l.file && f.startLine <= l.line && l.line <= f.endLine);
  if (l.function) {
    const named = all.filter((f) => f.name === l.function || (l.function === "fallback" && f.kind === "fallback") || (l.function === "receive" && f.kind === "receive") || (l.function === "constructor" && f.kind === "constructor"));
    if (named.length === 1) return named[0]!.body ? named[0]! : null;
    const c = containing(named); return c.length === 1 && c[0]!.body ? c[0]! : null;
  }
  const c = containing(all); return c.length === 1 && c[0]!.body ? c[0]! : null;
}

/** the model's id of a function in a component's dispatch context (protocol-model.ts `sig`) */
export function modelFunctionId(component: string, f: FunctionDef): string {
  const sig = f.kind === "function" ? `${f.name}(${f.params.map((p) => p.type).join(",")})` : f.kind === "constructor" ? `constructor@${f.contract}` : f.kind;
  return `${component}.${sig}`;
}
export type ModelFunction = Extract<SharedProtocolModel["sections"]["actors_permissions"], { status: "computed" }>["functions"][number];
export type ModelRole = Extract<SharedProtocolModel["sections"]["actors_permissions"], { status: "computed" }>["roles"][number];
export type ModelVariable = Extract<SharedProtocolModel["sections"]["state"], { status: "computed" }>["variables"][number];
export function modelPermissions(m: ModelInput): Extract<SharedProtocolModel["sections"]["actors_permissions"], { status: "computed" }> | null {
  const s = m.doc.sections.actors_permissions; return s.status === "computed" ? s : null;
}
export function modelState(m: ModelInput): Extract<SharedProtocolModel["sections"]["state"], { status: "computed" }> | null {
  const s = m.doc.sections.state; return s.status === "computed" ? s : null;
}
/** what the shared model says about a function's reachability (entry point, caller-side guard), as one recorded fact */
export function modelFunctionFact(m: ModelInput, id: string): string {
  const f = modelPermissions(m)?.functions.find((x) => x.function === id);
  return f ? `model ${m.sha256.slice(0, 12)}: ${id} entry_point=${f.entry_point} caller_guarded=${f.caller_guarded}${f.modifiers.length ? ` modifiers=${f.modifiers.join(",")}` : ""}` : `model ${m.sha256.slice(0, 12)}: ${id} is not an entry point or constructor in the model`;
}
/**
 * The model's internal callers of a function. Internal call edges name their target as `Component.name` (no signature), so a function is
 * looked up by its full id and by that short form (overloads of one name are then merged: a caller of any of them counts).
 */
export function modelCallers(m: ModelInput, id: string): string[] | null {
  const s = m.doc.sections.functions; if (s.status !== "computed") return null;
  const short = id.replace(/\(.*$/, "");
  return [...new Set(s.callers.filter((c) => c.function === id || c.function === short).flatMap((c) => c.callers))].sort();
}

// -------------------------------------------------------------------------------------------- walking
export type Ctx = { condition: boolean; stmt: Stmt };
/** every expression of the statements with whether it sits inside a decision (require/assert argument, if/loop condition, ternary test) */
export function walk(stmts: readonly Stmt[], f: (e: Expr, ctx: Ctx) => void): void {
  const ex = (e: Expr | null | undefined, ctx: Ctx): void => {
    if (!e) return; f(e, ctx);
    switch (e.k) {
      case "member": ex(e.obj, ctx); break; case "index": ex(e.obj, ctx); ex(e.idx, ctx); break;
      case "call": {
        const decision = e.fn.k === "id" && (e.fn.name === "require" || e.fn.name === "assert");
        ex(e.fn, ctx); e.args.forEach((a, i) => ex(a, decision && i === 0 ? { ...ctx, condition: true } : ctx)); Object.values(e.opts).forEach((o) => ex(o, ctx)); break;
      }
      case "unary": ex(e.e, ctx); break; case "binary": case "assign": ex(e.l, ctx); ex(e.r, ctx); break;
      case "update": case "delete": ex(e.e, ctx); break; case "ternary": ex(e.c, { ...ctx, condition: true }); ex(e.a, ctx); ex(e.b, ctx); break;
      case "tuple": e.items.forEach((i) => ex(i, ctx)); break; case "new": e.args.forEach((a) => ex(a, ctx)); break;
    }
  };
  for (const s of stmts) {
    const ctx: Ctx = { condition: false, stmt: s };
    switch (s.k) {
      case "expr": ex(s.e, ctx); break; case "decl": ex(s.init, ctx); break;
      case "if": ex(s.cond, { ...ctx, condition: true }); walk(s.then, f); walk(s.els, f); break;
      case "loop": ex(s.cond, { ...ctx, condition: true }); walk(s.body, f); break; case "block": walk(s.body, f); break;
      case "return": ex(s.e, ctx); break; case "try": ex(s.call, ctx); walk(s.body, f); s.catches.forEach((c) => walk(c, f)); break;
    }
  }
}
export function stmtsOf(stmts: readonly Stmt[], f: (s: Stmt) => void): void {
  for (const s of stmts) { f(s); if (s.k === "if") { stmtsOf(s.then, f); stmtsOf(s.els, f); } if (s.k === "loop" || s.k === "block") stmtsOf(s.body, f); if (s.k === "try") { stmtsOf(s.body, f); s.catches.forEach((c) => stmtsOf(c, f)); } }
}
/** `(e)` is parsed as a one-item tuple */
export const strip = (e: Expr): Expr => (e.k === "tuple" && e.items.length === 1 && e.items[0] ? strip(e.items[0]) : e);
export const mentions = (e: Expr | null | undefined, name: string): boolean => { let hit = false; if (e) walk([{ k: "expr", e, line: 0 }], (x) => { if (x.k === "id" && x.name === name) hit = true; }); return hit; };

// -------------------------------------------------------------------------------------------- types
/** declared local variables of a function (name -> type), from its declarations as written */
export function localTypes(fn: FunctionDef): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of [...fn.params, ...fn.returns]) if (p.name) out.set(p.name, p.type);
  if (fn.body) stmtsOf(fn.body, (s) => { if (s.k === "decl") s.names.forEach((n, i) => { if (n && s.types[i]) out.set(n, s.types[i]!); }); });
  return out;
}
const valueOf = (mappingType: string): string => (mappingType.replace(/\s+/g, " ").split("=>").pop() ?? "").replace(/[) ]*$/g, "").trim();
/** the declared type of an expression where the declarations say it (locals, parameters, state, mapping values, casts); null otherwise */
export function typeOf(ix: ProgramIndex, fn: FunctionDef, e: Expr): string | null {
  e = strip(e);
  if (e.k === "id") { if (e.name === "this") return "this"; const l = localTypes(fn).get(e.name); if (l) return l; return ix.stateVar(fn.contract, e.name)?.type ?? null; }
  if (e.k === "member" && e.obj.k === "id" && (e.obj.name === "msg" || e.obj.name === "tx") && (e.name === "sender" || e.name === "origin")) return "address";
  if (e.k === "member" && e.name === "balance") return "uint";
  if (e.k === "call" && e.fn.k === "id" && /^(address|payable|bool|bytes\d*|u?int\d*)$/.test(e.fn.name)) return e.fn.name === "payable" ? "address" : e.fn.name;
  if (e.k === "call" && e.fn.k === "id" && ["keccak256", "sha3", "sha256", "ripemd160", "blockhash"].includes(e.fn.name)) return "bytes32";
  if (e.k === "index") { let base: Expr = e; let depth = 0; while (base.k === "index") { base = base.obj; depth++; }
    const t = typeOf(ix, fn, base); if (!t) return null; let cur = t;
    for (let i = 0; i < depth; i++) { if (/^mapping/.test(cur)) cur = valueOf(cur); else if (/\[[^\]]*\]\s*$/.test(cur)) cur = cur.replace(/\s*\[[^\]]*\]\s*$/, ""); else return null; }
    return cur; }
  if (e.k === "bool") return "bool";
  if (e.k === "unary" && e.op === "!") return "bool";
  if (e.k === "binary" && ["==", "!=", "<", ">", "<=", ">=", "&&", "||"].includes(e.op)) return "bool";
  return null;
}
export const isAddressType = (t: string | null): boolean => !!t && /^address(\s+payable)?$/.test(t.trim());

// -------------------------------------------------------------------------------------------- ether movement and external calls
/** does any contract or interface of the snapshot declare a one-parameter function with this name (so `x.name(v)` may be a typed call)? */
const declaresOneArg = (ix: ProgramIndex, name: string): boolean => [...ix.contracts.values()].some((c) => c.functions.some((f) => f.name === name && f.params.length === 1));
export type EtherSend = { kind: "send" | "transfer" | "call-value" | "selfdestruct" | "external-value"; target: Expr; amount: Expr | null; line: number; basis: string };
/**
 * `x.send(v)` / `x.transfer(v)` is an ETHER transfer (2300-gas stipend) when x is declared an address (or is msg.sender / tx.origin / a
 * cast to address), or when x's type is not resolvable here and no contract or interface of the snapshot declares a one-parameter
 * function of that name (so it cannot be a typed call to code in the snapshot). Null when this cannot be decided.
 */
export function stipendTransfer(ix: ProgramIndex, fn: FunctionDef, e: Expr): { target: Expr; amount: Expr; basis: string } | null | "not-ether" {
  if (e.k !== "call" || e.fn.k !== "member" || (e.fn.name !== "send" && e.fn.name !== "transfer") || e.args.length !== 1 || Object.keys(e.opts).length) return "not-ether";
  const target = e.fn.obj; const t = typeOf(ix, fn, target);
  if (isAddressType(t)) return { target, amount: e.args[0]!, basis: `${exprText(target)} is declared ${t}` };
  if (t && ix.isContractLike(t.trim())) {
    const name = e.fn.name;
    // a typed call when the contract declares it; otherwise a pre-0.5 address member on a contract-typed value, which is not decided here
    return ix.linearize(t.trim()).some((c) => c.functions.some((f) => f.name === name && f.params.length === 1)) ? "not-ether" : null;
  }
  if (t === null && !declaresOneArg(ix, e.fn.name)) return { target, amount: e.args[0]!, basis: `${exprText(target)} has no type declared where this method reads it, and no contract or interface of the snapshot declares a one-parameter ${e.fn.name}` };
  return null;
}
/** every statement of the function's own body that can move ether out, with its target and amount (null when this is not decided) */
export function etherSends(ix: ProgramIndex, fn: FunctionDef): { sends: EtherSend[]; undecided: string[] } {
  const sends: EtherSend[] = []; const undecided: string[] = [];
  if (!fn.body) return { sends, undecided: [`${fn.name || fn.kind} has no body`] };
  walk(fn.body, (e) => {
    if (e.k !== "call") return;
    if (e.fn.k === "id" && (e.fn.name === "selfdestruct" || e.fn.name === "suicide") && e.args[0]) { sends.push({ kind: "selfdestruct", target: e.args[0], amount: null, line: e.line, basis: `${e.fn.name}(${exprText(e.args[0])})` }); return; }
    if (e.fn.k !== "member") return;
    const st = stipendTransfer(ix, fn, e);
    if (st && st !== "not-ether") { sends.push({ kind: e.fn.name === "send" ? "send" : "transfer", target: st.target, amount: st.amount, line: e.line, basis: st.basis }); return; }
    if (st === null) { undecided.push(`${at(fn, e.line)}: ${exprText(e.fn)}(...) may be an ether transfer or a typed call (the target's type is not decided here)`); return; }
    if (e.opts["value"]) sends.push({ kind: e.fn.name === "call" ? "call-value" : "external-value", target: e.fn.obj, amount: e.opts["value"], line: e.line, basis: `${exprText(e.fn)}{value: ${exprText(e.opts["value"])}}` });
  });
  return { sends, undecided };
}

/**
 * Every external interaction of a function, its modifiers and the internal functions they call (followed through the index, bounded):
 * `stipend` (an ether send/transfer, 2300 gas), or `full` (anything that can forward all gas or run unknown code: low-level call,
 * delegatecall, a typed call to another contract, `this.f()`, contract creation), or `unknown` (a call this method cannot classify).
 */
export type Interaction = { kind: "stipend" | "full" | "unknown"; at: string; what: string };
const ID_BUILTINS = new Set(["require", "assert", "revert", "keccak256", "sha3", "sha256", "ripemd160", "ecrecover", "addmod", "mulmod", "blockhash", "gasleft", "selfdestruct", "suicide", "address", "payable", "bool", "string", "bytes", "byte", "type"]);
export function interactions(ix: ProgramIndex, fn: FunctionDef, seen = new Set<FunctionDef>(), depth = 0): Interaction[] {
  if (seen.has(fn)) return []; seen.add(fn);
  const out: Interaction[] = [];
  if (depth > 6) return [{ kind: "unknown", at: at(fn, fn.startLine), what: "internal call chain deeper than this method follows" }];
  const bodies: Array<{ f: FunctionDef; body: Stmt[] }> = [];
  if (fn.body) bodies.push({ f: fn, body: fn.body });
  if (fn.kind !== "constructor") for (const m of fn.modifiers) { const d = ix.findModifier(fn.contract, m.name); if (d?.body) bodies.push({ f: { ...d, contract: fn.contract }, body: d.body }); else if (!d) { /* a base-constructor call or an unknown modifier */ if (!ix.isContractLike(m.name)) out.push({ kind: "unknown", at: at(fn, m.line), what: `modifier ${m.name} is not defined in the analysed files` }); } }
  for (const { f, body } of bodies) {
    stmtsOf(body, (s) => { if (s.k === "asm") out.push({ kind: "unknown", at: at(f, s.line), what: "inline assembly" }); });
    walk(body, (e) => {
      if (e.k === "new") { out.push({ kind: "full", at: at(f, e.line), what: `new ${e.type} (contract creation runs its constructor)` }); return; }
      if (e.k !== "call") return;
      const callee = e.fn;
      if (callee.k === "id") {
        const n = callee.name;
        if (ID_BUILTINS.has(n) || /^(u?int\d*|bytes\d+|u?fixed\w*)$/.test(n) || ix.isEvent(f.contract, n) || ix.isStruct(f.contract, n) || ix.isContractLike(n)) return;
        const target = ix.findFunction(f.contract, n, e.args.length);
        if (target?.body) { out.push(...interactions(ix, { ...target, contract: f.contract }, seen, depth + 1)); return; }
        out.push({ kind: "unknown", at: at(f, e.line), what: `call to ${n}, which is not resolved to a function body` }); return;
      }
      if (callee.k === "call") return; // `I(x)` casts are handled through the member call they are part of
      if (callee.k !== "member") { out.push({ kind: "unknown", at: at(f, e.line), what: `call ${exprText(callee)}` }); return; }
      const obj = callee.obj; const name = callee.name;
      if (obj.k === "id" && ["abi", "msg", "block", "tx", "string", "bytes", "super"].includes(obj.name)) {
        if (obj.name === "super") { const t = ix.linearize(f.contract).slice(1).flatMap((c) => c.functions).find((x) => x.name === name && x.params.length === e.args.length && x.body); if (t) out.push(...interactions(ix, { ...t, contract: f.contract }, seen, depth + 1)); else out.push({ kind: "unknown", at: at(f, e.line), what: `super.${name} not resolved` }); }
        return;
      }
      if ((name === "push" || name === "pop") && /\[[^\]]*\]\s*$|^bytes$/.test((typeOf(ix, f, obj) ?? "").trim())) return;
      const st = stipendTransfer(ix, f, e);
      if (st && st !== "not-ether") { out.push({ kind: "stipend", at: at(f, e.line), what: `${exprText(callee)}(${exprText(e.args[0])}): ${st.basis}` }); return; }
      if (st === null) { out.push({ kind: "unknown", at: at(f, e.line), what: `${exprText(callee)}(...): ether transfer or typed call is not decided` }); return; }
      if (obj.k === "id" && ix.contracts.get(obj.name)?.kind === "library") {
        const t = ix.contracts.get(obj.name)!.functions.find((x) => x.name === name && x.params.length === e.args.length);
        if (t?.body && (t.visibility === "internal" || t.visibility === "private")) { out.push(...interactions(ix, t, seen, depth + 1)); return; }
        out.push({ kind: "full", at: at(f, e.line), what: `${obj.name}.${name}(...): an external library function (delegatecall)` }); return;
      }
      const ot = typeOf(ix, f, obj);
      if (ot && /^(u?int\d*|bool|bytes\d*|string|address(\s+payable)?)$/.test(ot.trim()) && !["call", "delegatecall", "staticcall", "callcode", "send", "transfer"].includes(name)) {
        // `using L for T`: an internal library function of that name is followed; anything else is not decided
        const lib = [...ix.contracts.values()].filter((c) => c.kind === "library").flatMap((c) => c.functions).find((x) => x.name === name && x.params.length === e.args.length + 1 && x.body);
        if (lib && (lib.visibility === "internal" || lib.visibility === "private")) { out.push(...interactions(ix, lib, seen, depth + 1)); return; }
        out.push({ kind: "unknown", at: at(f, e.line), what: `${exprText(callee)}(...) on a ${ot} value: not resolved` }); return;
      }
      out.push({ kind: "full", at: at(f, e.line), what: `${exprText(callee)}(...)${["call", "delegatecall", "callcode"].includes(name) ? " (low-level, forwards all remaining gas unless limited)" : " (an external call that runs the callee's code with the remaining gas)"}` });
    });
  }
  return out;
}

/** is the expression a compile-time constant (a literal, a constant state variable, or arithmetic of those)? */
export function isConstant(ix: ProgramIndex, fn: FunctionDef, e: Expr): boolean {
  e = strip(e);
  if (e.k === "num" || e.k === "bool") return true;
  if (e.k === "id") { if (localTypes(fn).has(e.name)) return false; const v = ix.stateVar(fn.contract, e.name); return !!v && v.constant; }
  if (e.k === "binary" && ["+", "-", "*", "/", "%", "**"].includes(e.op)) return isConstant(ix, fn, e.l) && isConstant(ix, fn, e.r);
  if (e.k === "unary" && e.op === "-") return isConstant(ix, fn, e.e);
  return false;
}
/** the contract's own ether balance: `this.balance`, `address(this).balance` */
export function isOwnBalance(e: Expr): boolean {
  e = strip(e);
  if (e.k !== "member" || e.name !== "balance") return false;
  const o = strip(e.obj);
  return (o.k === "id" && o.name === "this") || (o.k === "call" && o.fn.k === "id" && (o.fn.name === "address" || o.fn.name === "payable") && !!o.args[0] && strip(o.args[0]).k === "id" && (strip(o.args[0]) as { name: string }).name === "this");
}
/** does the expression read the contract's own ether balance anywhere inside it (directly, or through a local assigned from it in the function)? */
export function readsOwnBalance(fn: FunctionDef, e: Expr): boolean {
  const tainted = new Set<string>();
  if (fn.body) stmtsOf(fn.body, (s) => {
    if (s.k === "decl" && s.init && s.names.length === 1 && s.names[0] && containsOwnBalance(s.init, tainted)) tainted.add(s.names[0]);
    if (s.k === "expr" && s.e.k === "assign" && s.e.l.k === "id" && containsOwnBalance(s.e.r, tainted)) tainted.add(s.e.l.name);
  });
  return containsOwnBalance(e, tainted);
}
function containsOwnBalance(e: Expr, tainted: ReadonlySet<string>): boolean {
  let hit = false; walk([{ k: "expr", e, line: 0 }], (x) => { if (isOwnBalance(x) || (x.k === "id" && tainted.has(x.name))) hit = true; }); return hit;
}
/** the modifiers' bodies of a function, as written (for checks a modifier makes) */
export function modifierBodies(ix: ProgramIndex, fn: FunctionDef): Stmt[][] {
  return fn.kind === "constructor" ? [] : fn.modifiers.map((m) => ix.findModifier(fn.contract, m.name)?.body ?? null).filter((b): b is Stmt[] => !!b);
}
const isCaller = (e: Expr): boolean => { e = strip(e); return e.k === "member" && e.obj.k === "id" && ((e.obj.name === "msg" && e.name === "sender") || (e.obj.name === "tx" && e.name === "origin")); };
/** does a statement list contain a decision (require/assert/if condition) that compares msg.sender or tx.origin for identity (`==` / `!=`)? */
export function checksCaller(stmts: readonly Stmt[]): boolean {
  let hit = false;
  walk(stmts, (e, ctx) => { if (ctx.condition && e.k === "binary" && (e.op === "==" || e.op === "!=") && (isCaller(e.l) || isCaller(e.r))) hit = true; });
  return hit;
}
