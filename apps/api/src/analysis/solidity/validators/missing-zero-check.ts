import type { ProgramIndex } from "../index.js";
import { exprText, type Expr, type FunctionDef } from "../parser.js";
import { abstain, at, etherSends, isAddressType, isOwnBalance, locateFunction, modelFunctionFact, modelFunctionId, modelPermissions, modifierBodies, strip, walk, type ConditionVerdict, type LeadLocator, type ModelInput } from "./common.js";

/**
 * missing-zero-check: does an address parameter that is NOT compared with zero reach a sink where the zero address has a CONSEQUENCE?
 *
 * The detector's trigger is "an address parameter is stored or used without a zero check". The extra condition tested here is the sink:
 *  - supports: the unchecked parameter is written to a PRIVILEGED ROLE variable (an authority role of the shared model) whose only other
 *    writers require the role itself (`transfer: by-holder`) or that only the constructor writes: a zero value leaves the role with no
 *    holder, permanently (no caller can be the zero address); or it is the DESTINATION of an ether transfer whose amount is not just the
 *    caller's own `msg.value`: a zero value sends ether the caller does not own to the zero address;
 *  - weakens: every unchecked address parameter reaches only sinks where zero has no such consequence: a role that an unprivileged entry
 *    point can set again (`transfer: open-writer`, so zero is not lasting), a variable that is not a role, never an ether destination and
 *    never a call target, or an ether transfer of exactly the caller's own `msg.value`; or every address parameter is compared with zero;
 *  - abstains: a sink whose consequence this rule does not decide (the parameter is passed on to another call, used as a call target,
 *    the destination of an amount of the whole balance PLUS something (it can only succeed when that something is zero),
 *    stored in a variable that is an ether destination or a call target elsewhere, or a role rewritten under another role's control).
 */
export const MISSING_ZERO_CHECK_CONDITION = "the unchecked address reaches a privileged role that cannot be set again once it is zero, or the destination of an ether transfer of funds other than the caller's own msg.value";

const isZero = (e: Expr): boolean => { e = strip(e); return (e.k === "num" && e.v === 0n) || (e.k === "call" && e.fn.k === "id" && (e.fn.name === "address" || e.fn.name === "payable") && !!e.args[0] && isZero(e.args[0])); };
const isId = (e: Expr, names: ReadonlySet<string>): string | null => { e = strip(e); return e.k === "id" && names.has(e.name) ? e.name : null; };

type Sink = { kind: "consequence" | "none" | "undecided"; text: string; at: string };

export function validateMissingZeroCheck(ix: ProgramIndex, model: ModelInput, lead: LeadLocator): ConditionVerdict {
  const fn = locateFunction(ix, lead);
  if (!fn?.body) return abstain(`the function ${lead.contract}.${lead.function || `(at line ${lead.line})`} is not found (or is ambiguous) in the re-parsed sources`);
  const perms = modelPermissions(model);
  if (!perms) return abstain("the shared model's actors_permissions section is not computed, so role facts cannot be read");
  const id = modelFunctionId(lead.contract, fn);
  const params = fn.params.filter((p) => p.name && isAddressType(p.type)).map((p) => p.name!);
  if (!params.length) return abstain(`${id} has no address parameter this method can follow`);
  // a zero check: a decision (require/assert/if) comparing the parameter with zero, in the body or a modifier
  const checked = new Set<string>();
  for (const body of [fn.body, ...modifierBodies(ix, fn)]) walk(body, (e, ctx) => {
    if (!ctx.condition || e.k !== "binary" || (e.op !== "==" && e.op !== "!=")) return;
    for (const [a, b] of [[e.l, e.r], [e.r, e.l]] as const) { const n = isId(a, new Set(params)); if (n && isZero(b)) checked.add(n); }
  });
  const unchecked = params.filter((p) => !checked.has(p));
  if (!unchecked.length) return { outcome: "weakens", anchors: [at(fn, fn.startLine)], reason: `every address parameter of ${id} (${params.join(", ")}) is compared with zero in a decision before use`, facts: [] };

  const lin = ix.linearize(lead.contract);
  const allFns: FunctionDef[] = lin.flatMap((c) => [...c.functions, ...c.modifiers]).filter((f) => f.body).map((f) => ({ ...f, contract: lead.contract }));
  const sinks: Sink[] = [];
  for (const p of unchecked) {
    const alias = new Set([p]); const stored = new Set<string>();
    walk(fn.body, (e) => {
      if (e.k === "assign" && e.op === "=" && isId(e.r, alias)) {
        const t = strip(e.l);
        if (t.k === "id" && fn.params.every((x) => x.name !== t.name) && ix.stateVar(lead.contract, t.name)) stored.add(t.name); else if (t.k === "id") alias.add(t.name);
        else sinks.push({ kind: "undecided", text: `${p} is stored into ${exprText(t)} (an indexed or member location this rule does not follow)`, at: at(fn, e.line) });
      }
    });
    for (const s of fn.body.flatMap((x) => (x.k === "decl" && x.init && isId(x.init, alias) && x.names[0] ? [x.names[0]] : []))) alias.add(s);
    const targets = new Set([...alias, ...stored]);
    // ether transfers of this function to the parameter (directly, through a local, or through the state variable it was just stored in)
    const { sends } = etherSends(ix, fn);
    for (const s of sends.filter((x) => isId(x.target, targets))) {
      const own = s.amount && strip(s.amount).k === "member" && exprText(strip(s.amount)) === "msg.value";
      // an amount of the WHOLE balance plus something more can only succeed when that something is zero: whether it ever moves funds
      // is not decided here (a classic honeypot shape), so it is no basis for a consequence
      const amt = s.amount ? strip(s.amount) : null;
      const overBalance = !!amt && amt.k === "binary" && amt.op === "+" && [amt.l, amt.r].some((x) => isOwnBalance(x));
      if (overBalance) { sinks.push({ kind: "undecided", text: `${p} is the destination of ${s.basis} of ${exprText(amt)}, more than the contract's whole balance unless the rest is zero; whether this transfer can ever succeed is not decided here`, at: at(fn, s.line) }); continue; }
      sinks.push(own ? { kind: "none", text: `${p} receives exactly the caller's own msg.value (${s.basis})`, at: at(fn, s.line) }
        : { kind: "consequence", text: `${p} is the destination of ${s.basis}${s.amount ? ` of ${exprText(s.amount)}` : ""}: a zero value sends ether the caller does not own to the zero address`, at: at(fn, s.line) });
    }
    // the parameter passed on or called (not followed)
    walk(fn.body, (e) => {
      if (e.k !== "call") return;
      const callee = e.fn;
      if (callee.k === "id" && ["require", "assert", "address", "payable", "keccak256", "sha3", "sha256"].includes(callee.name)) return;
      if (callee.k === "id" && ix.isEvent(fn.contract, callee.name)) return;
      if (e.args.some((a) => isId(a, alias))) sinks.push({ kind: "undecided", text: `${p} is passed to ${exprText(callee)}(...), which this rule does not follow`, at: at(fn, e.line) });
      const obj = callee.k === "member" ? strip(callee.obj) : null;
      const castOf = obj && obj.k === "call" && obj.fn.k === "id" && ix.isContractLike(obj.fn.name) && obj.args[0] ? obj.args[0] : null;
      if (obj && callee.k === "member" && !["send", "transfer"].includes(callee.name) && !e.opts["value"] && (isId(obj, targets) || (castOf && isId(castOf, targets)))) sinks.push({ kind: "undecided", text: `${p} is the target of ${exprText(callee)}(...) (a call to the zero address is not decided here)`, at: at(fn, e.line) });
    });
    // the state variables it is stored in
    for (const v of stored) {
      const role = perms.roles.find((r) => r.component === lead.contract && r.variable === v);
      const line = fn.body.length ? at(fn, (() => { let l = fn.startLine; walk(fn.body!, (e) => { if (e.k === "assign" && strip(e.l).k === "id" && (strip(e.l) as { name: string }).name === v) l = e.line; }); return l; })()) : at(fn, fn.startLine);
      if (role) {
        const roleAt = `${role.at[0]?.file ?? ""}:${role.at[0]?.line_start ?? 0}`;
        if (role.transfer === "by-holder" || role.transfer === "fixed-after-deployment") { sinks.push({ kind: "consequence", text: `${p} is written to ${v}, a privileged role (model: holder ${role.holder}, strength ${role.strength}, transfer ${role.transfer}; writers ${role.writers.join(", ")}): every other writer requires the role itself, so a zero value leaves it with no holder permanently`, at: line }); continue; }
        if (role.transfer === "open-writer") { const open = role.writers.filter((w) => /\[open\]$/.test(w)); sinks.push({ kind: "none", text: `${p} is written to the role ${v}, but the model lists an unguarded writer (${open.join(", ") || "open-writer"}), so a zero value is not lasting: any caller can set it again`, at: roleAt }); continue; }
        sinks.push({ kind: "undecided", text: `${p} is written to the role ${v}, which the model says is rewritten under ${role.transfer === "by-other-role" ? "another role's control" : `a ${role.transfer} control`} (${role.writers.join(", ")}); whether a zero value can be repaired is not decided here`, at: roleAt }); continue;
      }
      const usesAsDestination = allFns.flatMap((f) => etherSends(ix, f).sends.filter((s) => isId(s.target, new Set([v]))).map((s) => at(f, s.line)));
      if (usesAsDestination.length) { sinks.push({ kind: "undecided", text: `${p} is stored in ${v}, which is an ether destination at ${usesAsDestination.slice(0, 3).join(", ")}; whether a transfer to it can happen while it is zero is not decided here`, at: line }); continue; }
      let target: string | null = null; let callerCheck: string | null = null;
      for (const f of allFns) walk(f.body!, (e, ctx) => {
        if (e.k === "call" && e.fn.k === "member") { const o = strip(e.fn.obj); const c = o.k === "call" && o.fn.k === "id" && ix.isContractLike(o.fn.name) && o.args[0] ? strip(o.args[0]) : null; if ((o.k === "id" && o.name === v) || (c?.k === "id" && c.name === v)) target ??= at(f, e.line); }
        if (ctx.condition && e.k === "binary" && (e.op === "==" || e.op === "!=") && [e.l, e.r].some((x) => strip(x).k === "id" && (strip(x) as { name: string }).name === v) && [e.l, e.r].some((x) => /^(msg\.sender|tx\.origin)$/.test(exprText(strip(x))))) callerCheck ??= at(f, e.line);
      });
      if (target) { sinks.push({ kind: "undecided", text: `${p} is stored in ${v}, which is a call target at ${target}; the consequence of calling the zero address is not decided here`, at: line }); continue; }
      if (callerCheck) { sinks.push({ kind: "undecided", text: `${p} is stored in ${v}, which is compared with the caller at ${callerCheck} but is not a role of the model`, at: line }); continue; }
      sinks.push({ kind: "none", text: `${p} is stored in ${v}, which is not a privileged role in the model, never an ether destination and never a call target in ${lead.contract}`, at: line });
    }
    if (!sinks.length || !sinks.some((s) => s.text.startsWith(`${p} `))) sinks.push({ kind: "undecided", text: `${p} reaches no sink this rule recognises (not stored in state, not an ether destination)`, at: at(fn, fn.startLine) });
  }
  const facts = [...sinks.map((s) => `${s.at} [${s.kind}] ${s.text}`), modelFunctionFact(model, id), ...(checked.size ? [`compared with zero: ${[...checked].join(", ")}`] : [])];
  const hit = sinks.filter((s) => s.kind === "consequence");
  if (hit.length) return { outcome: "supports", anchors: hit.map((s) => s.at), reason: hit.map((s) => `${s.at}: ${s.text}`).join("; "), facts };
  const open = sinks.filter((s) => s.kind === "undecided");
  if (open.length) return abstain(open.map((s) => `${s.at}: ${s.text}`).join("; "), facts);
  return { outcome: "weakens", anchors: sinks.map((s) => s.at), reason: `no unchecked address parameter of ${id} reaches a sink where zero has a lasting or third-party consequence: ${sinks.map((s) => `${s.at}: ${s.text}`).join("; ")}`, facts };
}
