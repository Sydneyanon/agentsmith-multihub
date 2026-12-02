import type { ProgramIndex } from "../index.js";
import { exprText, type FunctionDef } from "../parser.js";
import { abstain, at, checksCaller, etherSends, interactions, modelFunctionFact, modelFunctionId, modelPermissions, modifierBodies, stmtsOf, strip, walk, type ConditionVerdict, type LeadLocator, type ModelInput } from "./common.js";

/**
 * locked-ether: can an UNPRIVILEGED caller put ether into the contract, and is there really no way for it to leave?
 *
 * The detector's trigger is "the contract has payable functions and no function that sends ether". The extra condition tested here is
 * who can deposit: the ether of an unprivileged depositor is locked only if a payable entry point accepts value from ANY caller.
 *  - supports: some payable entry point of the deployed contract has no caller-side guard (the shared model's `caller_guarded` is false
 *    and none of its modifiers checks msg.sender / tx.origin), does not require `msg.value == 0`, and no function of the contract's
 *    linearisation can move ether out (no send, transfer, call with value, selfdestruct, delegatecall or inline assembly);
 *  - weakens: ether CAN leave (this method finds a statement that sends it; the detector's premise does not hold), or every payable entry
 *    point is caller-guarded or refuses value, so only a privileged caller can lock its own ether;
 *  - abstains: something could move ether in a way this method does not decide (delegatecall, inline assembly, a send whose target type is
 *    not decided, an unresolved call), or the model or the contract is not available.
 */
export const LOCKED_ETHER_CONDITION = "a payable entry point accepts ether from any caller (no caller-side guard, value not refused), and nothing in the contract can send ether out";

export function validateLockedEther(ix: ProgramIndex, model: ModelInput, lead: LeadLocator): ConditionVerdict {
  const c = ix.contracts.get(lead.contract);
  if (!c) return abstain(`the contract ${lead.contract} is not found in the re-parsed sources`);
  if (c.kind !== "contract") return abstain(`${lead.contract} is ${c.kind === "interface" ? "an interface" : c.kind === "library" ? "a library" : "abstract"}: it is never deployed itself`);
  const perms = modelPermissions(model);
  if (!perms) return abstain("the shared model's actors_permissions section is not computed, so caller guards cannot be read");
  const lin = ix.linearize(lead.contract);
  const fns: FunctionDef[] = lin.flatMap((x) => [...x.functions, ...x.modifiers]).filter((f) => f.body).map((f) => ({ ...f, contract: lead.contract }));
  // can ether leave?
  const out: string[] = []; const undecided: string[] = [];
  for (const f of fns) {
    const { sends, undecided: u } = etherSends(ix, f); undecided.push(...u);
    for (const s of sends) out.push(`${at(f, s.line)} ${s.basis}`);
    stmtsOf(f.body!, (s) => { if (s.k === "asm") undecided.push(`${at(f, s.line)}: inline assembly (may move ether)`); });
    walk(f.body!, (e) => { if (e.k === "call" && e.fn.k === "member" && (e.fn.name === "delegatecall" || e.fn.name === "callcode")) undecided.push(`${at(f, e.line)}: ${exprText(e.fn)} runs other code in this contract's context (may move ether)`); });
    for (const i of interactions(ix, f)) if (i.kind !== "stipend" && /library function \(delegatecall\)/.test(i.what)) undecided.push(`${i.at}: ${i.what}`);
  }
  if (out.length) return { outcome: "weakens", anchors: out.map((x) => x.split(" ")[0]!), reason: `ether can leave ${lead.contract}: ${out.slice(0, 5).join("; ")}`, facts: out };
  if (undecided.length) return abstain(`whether ether can leave ${lead.contract} is not decided: ${undecided.slice(0, 5).join("; ")}`);
  // who can put ether in?
  const payable = ix.deployedEntryPoints(lead.contract).filter((f) => f.mutability === "payable");
  if (!payable.length) return abstain(`${lead.contract} has no payable entry point this method recognises (the detector's premise is not found)`);
  const facts: string[] = []; const open: string[] = []; const guarded: string[] = [];
  for (const f of payable) {
    const id = modelFunctionId(lead.contract, f); const mf = perms.functions.find((x) => x.function === id); facts.push(modelFunctionFact(model, id));
    const refuses = (() => { let r = false; walk(f.body ?? [], (e, ctx) => { if (ctx.condition && e.k === "binary" && e.op === "==" && [e.l, e.r].some((x) => exprText(strip(x)) === "msg.value") && [e.l, e.r].some((x) => { const s = strip(x); return s.k === "num" && s.v === 0n; })) r = true; }); return r; })();
    const modGuard = modifierBodies(ix, f).some((b) => checksCaller(b)) || checksCaller(f.body ?? []);
    if (!mf) { facts.push(`${id}: not found in the model`); continue; }
    if (refuses) guarded.push(`${id} requires msg.value == 0`);
    else if (mf.caller_guarded || modGuard) guarded.push(`${id} is caller-guarded (${mf.caller_guarded ? "model caller_guarded" : "a check on msg.sender in its body or modifiers"})`);
    else open.push(`${at(f, f.startLine)} ${id} accepts ether from any caller (model caller_guarded=false, no check on msg.sender in its body or modifiers, value not refused)`);
  }
  if (open.length) return { outcome: "supports", anchors: open.map((x) => x.split(" ")[0]!), reason: `${open.join("; ")}; and no function of ${lead.contract}'s linearisation (${lin.map((x) => x.name).join(", ")}) sends ether, self-destructs, delegatecalls or uses inline assembly`, facts };
  if (guarded.length === payable.length) return { outcome: "weakens", anchors: payable.map((f) => at(f, f.startLine)), reason: `only a privileged caller can send ether in: ${guarded.join("; ")}`, facts };
  return abstain(`a payable entry point is not described by the model: ${facts.join("; ")}`, facts);
}
