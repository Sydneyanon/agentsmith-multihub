import type { ProgramIndex } from "../index.js";
import { abstain, interactions, locateFunction, modelFunctionFact, modelFunctionId, type ConditionVerdict, type LeadLocator, type ModelInput } from "./common.js";

/**
 * reentrancy (gas stipend): does any external call on the lead's path forward ENOUGH GAS to re-enter and change state?
 *
 * The detector's trigger is "state is read or written after an external call". A re-entrant exploit additionally needs the call to hand
 * the callee enough gas to run code that changes state. This rule never SUPPORTS a reentrancy lead (forwarding gas is the trigger's own
 * premise, and whether re-entry gains anything is the reentrancy execution validator's question); it only tests the one condition whose
 * absence is decidable:
 *  - weakens: every external interaction of the function, its modifiers and the internal functions they call is an ether `send` or
 *    `transfer` to an address (the 2300-gas stipend). Under the current gas schedule a frame entered with the stipend cannot write storage
 *    (EIP-2200: SSTORE fails when 2300 gas or less is left) and cannot send ether on (a value call costs more than the stipend), so a
 *    re-entrant call cannot change this contract's state or move its ether;
 *  - abstains: some interaction forwards all remaining gas or runs unknown code (a low-level call, a typed call to another contract, a
 *    delegatecall, contract creation, an external library), or cannot be classified (inline assembly, an unresolved call); or no external
 *    interaction is found by this method; or the function is not found.
 * The gas-schedule assumption (Ethereum mainnet since Istanbul) is recorded with every weakening.
 */
export const REENTRANCY_GAS_STIPEND_CONDITION = "some external call on the path forwards more than the 2300-gas stipend (so a re-entrant frame could write storage or move ether)";
export const GAS_ASSUMPTION = "assumes the Ethereum mainnet gas schedule since Istanbul (EIP-2200: SSTORE needs more than 2300 gas left); on a chain with another schedule this does not hold";

export function validateReentrancyGasStipend(ix: ProgramIndex, model: ModelInput, lead: LeadLocator): ConditionVerdict {
  const fn = locateFunction(ix, lead);
  if (!fn?.body) return abstain(`the function ${lead.contract}.${lead.function || `(at line ${lead.line})`} is not found (or is ambiguous) in the re-parsed sources`);
  const id = modelFunctionId(lead.contract, fn);
  const xs = interactions(ix, { ...fn, contract: lead.contract });
  const facts = [...xs.map((x) => `${x.at} [${x.kind}] ${x.what}`), modelFunctionFact(model, id)];
  if (!xs.length) return abstain(`no external interaction is found on ${id} by this method`, facts);
  const full = xs.filter((x) => x.kind === "full"); const unknown = xs.filter((x) => x.kind === "unknown");
  if (full.length) return abstain(`${full[0]!.at}: ${full[0]!.what}${full.length > 1 ? ` (and ${full.length - 1} more)` : ""}; enough gas to re-enter may be forwarded, which is the reentrancy validator's question, not this rule's`, facts);
  if (unknown.length) return abstain(`${unknown[0]!.at}: ${unknown[0]!.what}; the interaction cannot be classified by this rule`, facts);
  return { outcome: "weakens", anchors: xs.map((x) => x.at),
    reason: `every external interaction of ${id} (${xs.length}) is an ether send/transfer with the 2300-gas stipend (${xs.map((x) => `${x.at} ${x.what}`).join("; ")}): a re-entrant frame cannot write storage or send ether on, so stale state cannot be exploited by re-entry; ${GAS_ASSUMPTION}`, facts };
}
