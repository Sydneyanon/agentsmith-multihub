import type { ProgramIndex } from "../index.js";
import { exprText, type Expr } from "../parser.js";
import { abstain, at, modelFunctionFact, isAddressType, locateFunction, modelFunctionId, readsOwnBalance, strip, typeOf, walk, type ConditionVerdict, type LeadLocator, type ModelInput } from "./common.js";

/**
 * strict-equality: does a strict equality (`==` / `!=`) in the lead's function compare a value an OUTSIDER can change unilaterally?
 *
 * The detector's trigger is "a strict equality the detector considers dangerous". The extra condition tested here is about the OPERANDS:
 *  - supports: an operand is (or is computed from) the contract's own ether balance (`this.balance`, `address(this).balance`). Anyone can
 *    change that without calling the contract (ether forced in by `selfdestruct` or as a block reward), so the equality can be made false
 *    (or `!=` true) by an outsider, whoever may call the function;
 *  - weakens: EVERY strict equality of the function compares values that are not ordered quantities an outsider can push past the
 *    compared value: a boolean against a boolean literal (`x == false` is the test `!x`), an address identity (`msg.sender == owner`),
 *    or two hashes / fixed-size byte values (`bytes32`: equality is the only meaningful relation);
 *  - abstains: an equality compares an ordered quantity (an integer from state, a token balance read from another contract, a timestamp)
 *    whose manipulability by an outsider this rule does not decide, or the function is not found.
 */
export const STRICT_EQUALITY_CONDITION = "an operand of a strict equality is the contract's own ether balance, which an outsider can change without calling the contract (forced ether)";

type Kind = "own-balance" | "boolean" | "identity" | "hash" | "quantity";
function kindOf(ix: ProgramIndex, fn: Parameters<typeof typeOf>[1], l: Expr, r: Expr): { kind: Kind; why: string } {
  const sides = [strip(l), strip(r)];
  if (sides.some((s) => readsOwnBalance(fn, s))) return { kind: "own-balance", why: "reads the contract's own ether balance" };
  if (sides.some((s) => s.k === "bool")) return { kind: "boolean", why: "compares with a boolean literal" };
  const types = sides.map((s) => typeOf(ix, fn, s));
  if (sides.some((s) => s.k === "call" && s.fn.k === "member" && s.fn.name === "balanceOf")) return { kind: "quantity", why: "reads a token balance from another contract (whether an outsider can transfer it in depends on that token's code)" };
  const caller = (s: Expr) => s.k === "member" && s.obj.k === "id" && ((s.obj.name === "msg" && s.name === "sender") || (s.obj.name === "tx" && s.name === "origin"));
  if (sides.some(caller)) return { kind: "identity", why: "compares an address with the caller (an identity check)" };
  if (types.every((t) => isAddressType(t))) return { kind: "identity", why: "compares two addresses (an identity check)" };
  if (types.every((t) => !!t && /^bytes([1-9]|[12]\d|3[0-2])$/.test(t.trim()))) return { kind: "hash", why: `compares two fixed-size byte values (${types.join(", ")})` };
  if (types.every((t) => t === "bool")) return { kind: "boolean", why: "compares two booleans" };
  return { kind: "quantity", why: `compares ${types.map((t) => t ?? "a value of undecided type").join(" with ")}` };
}

export function validateStrictEquality(ix: ProgramIndex, model: ModelInput, lead: LeadLocator): ConditionVerdict {
  const fn = locateFunction(ix, lead);
  if (!fn?.body) return abstain(`the function ${lead.contract}.${lead.function || `(at line ${lead.line})`} is not found (or is ambiguous) in the re-parsed sources`);
  const eqs: Array<{ e: Expr & { k: "binary" }; kind: Kind; why: string }> = [];
  walk(fn.body, (e) => { if (e.k === "binary" && (e.op === "==" || e.op === "!=")) eqs.push({ e, ...kindOf(ix, fn, e.l, e.r) }); });
  const id = modelFunctionId(lead.contract, fn);
  if (!eqs.length) return abstain(`no strict equality is found in ${id} by this method`);
  const show = (x: (typeof eqs)[number]) => `${at(fn, x.e.line)} \`${exprText(x.e).slice(0, 160)}\` ${x.why}`;
  const forced = eqs.filter((x) => x.kind === "own-balance");
  if (forced.length) return { outcome: "supports", anchors: forced.map((x) => at(fn, x.e.line)),
    reason: `${show(forced[0]!)}: an outsider can change the contract's ether balance without calling it (selfdestruct to it, or a block reward), so this equality can be made to fail${forced.length > 1 ? ` (${forced.length} such equalities)` : ""}`,
    facts: [...eqs.map(show), modelFunctionFact(model, id)] };
  const open = eqs.filter((x) => x.kind === "quantity");
  if (open.length) return abstain(`${show(open[0]!)}: an ordered quantity whose manipulability by an outsider this rule does not decide${open.length > 1 ? ` (${open.length} such equalities)` : ""}`, eqs.map(show));
  return { outcome: "weakens", anchors: eqs.map((x) => at(fn, x.e.line)),
    reason: `every strict equality in ${id} (${eqs.length}) compares values an outsider cannot push past the compared value: ${eqs.map((x) => `${at(fn, x.e.line)} ${x.why}`).join("; ")}`, facts: eqs.map(show) };
}
