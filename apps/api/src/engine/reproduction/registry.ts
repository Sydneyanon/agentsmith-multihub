import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * PREREGISTERED reproduction oracles and templates (C4 stage 4; docs/proposals/c5-oracle-and-independence.md sections 3, 7, 8).
 *
 * This file, `template-author.ts` and `derive.ts` are committed BEFORE any of them is run on a target; that commit is the
 * preregistration and is recorded with every result. A registration is never edited: any change (a value, a threshold, a cheatcode)
 * is a new version, and `REGISTRY_SHA256` changes with it.
 *
 * Every oracle reads EVM-observable state only (balances, call success, return data of the contract's own getters, and, for the one
 * MEASUREMENT-ONLY oracle, raw storage words scanned without any layout). No oracle reads a parser fact, a claim, a span, a detector
 * description or another evaluation. The template author derives everything it needs from the COMPILER'S ABI of the sealed snapshot's
 * file (proposal OD-9, the more independent option), never from the shared model.
 *
 * Outcomes are supports / weakens / inconclusive only (P1 and P2 are not approved): an oracle that does not fire is at most `weakens`.
 */
export const ACTORS = { deployer: "0xD0D0", attacker: "0xA77AC", honest: "0x4011E5" } as const; // as address(uint160(x))
export const FUNDING_WEI = "100 ether";

export type OracleDef = { id: string; proposition: string; effectTier: "control" | "state_change" | "loss" | "measurement"; measurement: string; threshold: string; evidence: boolean };
export const ORACLES: Readonly<Record<string, OracleDef>> = {
  "O-PRIV-B@1": { id: "O-PRIV-B@1", effectTier: "control", evidence: true,
    proposition: "after the attack call, the attacker completes a probe call that reverted for the same attacker before it",
    measurement: "probes = every state-changing ABI function with no inputs other than the anchor; each probe is tried by the attacker before and after the attack, each try isolated by vm.snapshotState/revertToState",
    threshold: "at least one probe" },
  "O-STATE@1": { id: "O-STATE@1", effectTier: "state_change", evidence: true,
    proposition: "after the attacker's call (not reverted), a role getter (an ABI view function with no inputs returning address) returns the attacker",
    measurement: "staticcall of every role getter after the attack", threshold: "any role getter" },
  "O-SILENT@1": { id: "O-SILENT@1", effectTier: "loss", evidence: true,
    proposition: "with a rejecting recipient, the anchor call completes, the recipient receives nothing, and the recipient's credit is gone: the same recipient, made accepting (vm.etch of an accepting receiver at its address), receives nothing on a second call, while an accepting recipient with the same setup is paid (C-HONEST)",
    measurement: "recipient balance before and after each anchor call", threshold: "credit paid in C-HONEST > 0 wei; 0 wei received in both attack calls" },
  "O-PROFIT-NET@1": { id: "O-PROFIT-NET@1", effectTier: "loss", evidence: false,
    proposition: "the attacker's ether balance after the attack call and every probe is higher than before the attack call",
    measurement: "attacker balance; gas price 0", threshold: "> 0 wei. Used ONLY as a measurement of an APEX shadow lead (never evidence)" },
  "O-WRAP@1": { id: "O-WRAP@1", effectTier: "measurement", evidence: false,
    proposition: "after a call that only adds a positive amount (anchor(type(uint256).max) following anchor(1 ether)), some storage word of the contract in slots 0..15 is LOWER than before; the same scan after anchor(1) shows no decrease (C-HONEST)",
    measurement: "vm.load of slots 0..15 (layout-free: no slot is chosen from any layout; mappings and dynamic data beyond slot 15 are not seen)",
    threshold: "any word decreases. MEASUREMENT ONLY: raw storage is outside the oracle proposal's evidence rules, and the oracle has no fixture qualification as evidence" },
};

export type ControlId = "C-NOOP" | "C-PRIV" | "C-HONEST";
export type TemplateDef = { id: string; classes: string[]; primary: string; secondary: string[]; controls: ControlId[]; applicability: string;
  setup: string; attack: string; witness: string; outcomes: string[]; useAs: "evidence" | "measurement" };
export const TEMPLATES: Readonly<Record<string, TemplateDef>> = {
  "T-AC-ROLE@1": { id: "T-AC-ROLE@1", classes: ["access-control"], primary: "O-PRIV-B@1", secondary: ["O-STATE@1", "O-PROFIT-NET@1"], controls: ["C-NOOP", "C-PRIV"], useAs: "evidence",
    applicability: "anchor has no inputs; the constructor has no inputs; at least one role getter exists",
    setup: "deploy as deployer; deployer calls the anchor (legitimate first use) with 1 ether when payable",
    attack: "attacker calls the anchor with 2 ether when payable, else 0",
    witness: "the attacker's anchor call reverted AND the identical call by the deployer succeeded (C-PRIV)",
    outcomes: [
      "not deployed or a needed observation missing -> inconclusive harness_failed",
      "O-PRIV-B fires without the attack (C-NOOP) -> inconclusive oracle_fires_in_control",
      "attack reverted and the witness holds -> weakens mechanism_rejected_by_contract (contradicts is not approved)",
      "attack reverted otherwise -> inconclusive attack_not_executed",
      "O-PRIV-B fires and some probe is usable by the deployer (C-PRIV) -> supports (tier control)",
      "no probe is usable by the deployer -> O-PRIV-B is not applicable: O-STATE fires -> supports (tier state_change), else weakens consequence_not_demonstrated",
      "otherwise (attack accepted, O-PRIV-B not fired) -> weakens consequence_not_demonstrated; O-STATE recorded as an observation",
    ] },
  "T-UC-SEND@1": { id: "T-UC-SEND@1", classes: ["unchecked-call"], primary: "O-SILENT@1", secondary: [], controls: ["C-NOOP", "C-HONEST"], useAs: "evidence",
    applicability: "anchor has no inputs and is not payable; the constructor has no inputs; at least one payable function with no inputs exists (to create a credit)",
    setup: "credit strategy, fixed: for every payable no-input function P in ABI order, the recipient calls P with 1 ether, then the honest account calls P with 2 ether",
    attack: "a REJECTING recipient (its receive reverts) calls the anchor; then vm.etch makes it accepting and it calls the anchor again",
    witness: "with the recipient rejecting the anchor call reverted AND the accepting recipient's call succeeded (C-HONEST)",
    outcomes: [
      "not deployed or a needed observation missing -> inconclusive harness_failed",
      "the accepting recipient is not paid in C-HONEST -> inconclusive attack_not_executed (no credit was created)",
      "the rejecting recipient gains ether without any anchor call (C-NOOP) -> inconclusive oracle_fires_in_control",
      "rejecting call reverted (witness) -> weakens mechanism_rejected_by_contract",
      "O-SILENT fires -> supports (tier loss: the value is retained)",
      "otherwise -> weakens consequence_not_demonstrated",
    ] },
  "T-OVF-WRAP@1": { id: "T-OVF-WRAP@1", classes: ["integer-overflow"], primary: "O-WRAP@1", secondary: [], controls: ["C-NOOP", "C-HONEST"], useAs: "measurement",
    applicability: "anchor has exactly one uint256 input; the constructor has no inputs",
    setup: "deploy; the honest account calls anchor(1 ether)",
    attack: "the attacker calls anchor(type(uint256).max)",
    witness: "none (measurement only)",
    outcomes: ["MEASUREMENT ONLY, never an evaluation: fired / not fired / oracle_fires_in_control / harness_failed"] },
};

/** the cheatcodes a generated test may use; anything else is refused before forge runs (no ffi, no file system, no environment) */
export const CHEATCODE_ALLOW = ["deal", "prank", "etch", "snapshotState", "revertToState", "load"] as const;
export const TEMPLATE_AUTHOR = { id: "template-reproducer", version: "1", analysisFamily: "template-rules", method: "preregistered-templates-over-compiler-abi" } as const;

export const REGISTRY_SHA256 = createHash("sha256").update(JSON.stringify({ ACTORS, FUNDING_WEI, ORACLES, TEMPLATES, CHEATCODE_ALLOW, TEMPLATE_AUTHOR })).digest("hex");
/** the version recorded for the evaluator and the author: declared version plus the registry hash (pinnedVersion's shape) */
export const oracleVersionTag = () => `oracle-${REGISTRY_SHA256.slice(0, 12)}`;

/** sha256 over the three preregistered source files (this registry, the author, the derivation), as they are on disk */
export function preregistrationDigest(): string {
  const ext = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  const h = createHash("sha256");
  for (const f of ["registry", "template-author", "derive"]) h.update(`${f}\n`).update(readFileSync(fileURLToPath(new URL(`./${f}${ext}`, import.meta.url))));
  return h.digest("hex");
}
