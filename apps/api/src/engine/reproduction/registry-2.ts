import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ACTORS, CHEATCODE_ALLOW, FUNDING_WEI, ORACLES, TEMPLATE_AUTHOR, TEMPLATES, type OracleDef, type TemplateDef } from "./registry.js";

/**
 * CANDIDATE registry 2 (master plan B10; Grok grok15 F: "yes to registry-2.ts beside the frozen registry.ts"). DRAFT, not preregistered
 * until it is committed and reviewed; used ONLY by the candidate path (candidate-2.ts and scripts/brain-cycle/foundry-2.ts). Nothing in
 * production, the workflow steps or the frozen brain cycle imports it.
 *
 * It re-exports the FROZEN registry unchanged (ACTORS, FUNDING_WEI, ORACLES, TEMPLATES, CHEATCODE_ALLOW, TEMPLATE_AUTHOR come from
 * registry.ts, which is not edited) and adds one template, T-RE-CALLBACK@1, for the reentrancy class, with its oracle O-REENTER@1. The
 * frozen files' sha256 are recorded below (`FROZEN_FILES_SHA256`) and checked by a test: registry-2 is only meaningful beside exactly
 * those bytes.
 *
 * The same input contract as the frozen author: the anchor (file, contract, function), the class and the COMPILER'S ABI and creation
 * bytecode of the anchor's contract. Never the lead's claim, rationale, span or lines.
 */
export { ACTORS, FUNDING_WEI, ORACLES, TEMPLATES, CHEATCODE_ALLOW, TEMPLATE_AUTHOR };
export type { OracleDef, TemplateDef };

/** the sha256 of the frozen files as they are on disk at the B10 branch point (claude/brief-p1 236f03b); a test re-hashes them */
export const FROZEN_FILES_SHA256: Readonly<Record<string, string>> = {
  "apps/api/src/engine/reproduction/registry.ts": "d2892f32c31d5196079ca0d13e4209ba054cea791e3e2a4cbd4097159ad42ef1",
  "apps/api/src/engine/reproduction/template-author.ts": "db9907ae41a7243f7503be2b3803717ad9ae86d1c1d8e8652f1f797c8ff0362e",
  "apps/api/src/engine/reproduction/derive.ts": "9df891232eb04ccc5f94588fbf9343983e1e63fe3e5ea9e76e458e65f6165a38",
  "apps/api/src/engine/reproduction/run-template.ts": "07e0de51836363889426a571e7285b32947e712e7b12116182a66b2cfb103184",
  "scripts/brain-cycle/foundry.ts": "8bc325d7bf24cb668ae2b847beec95a57ffbf1b36fe6c5a86aa92fa2cfec0c5a",
  "scripts/brain-cycle/cells.ts": "0bff0a1d4a2819f39d0aeabe9f353a6dc7776b22d589218580410cd3da351647",
  "scripts/brain-cycle/apex.ts": "eab8603dbee8edaffd7d0d9d4d79097ce0c8df86aaf92767baf476cd1fbe3a93",
  "scripts/brain-cycle/experiments.ts": "d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0",
};

/** how many times the attacker's receiver re-enters the anchor inside one attack call (fixed) */
export const REENTRY_DEPTH = 2;
/** the block timestamp set before deployment (fixed): forge's default of 1 makes every "now >= t + period" check fail */
export const BLOCK_TIMESTAMP = 1_700_000_000;
/** the argument policy for the anchor and the credit functions (fixed before any run) */
export const ARGUMENT_POLICY_2 = "address=the caller; uint256=the call's credit amount (1 ether in the anchor call; the ether sent in a credit call); other uintN,intN=1; bool=true; bytesN=0x01 repeated; anything else (arrays, bytes, string, tuples): abstain";

export const ORACLES_2: Readonly<Record<string, OracleDef>> = {
  ...ORACLES,
  "O-REENTER@1": { id: "O-REENTER@1", effectTier: "loss", evidence: true,
    proposition: "a receiver that re-enters the anchor from its receive/fallback completes the attack call with at least one re-entrant anchor call completed, and receives MORE ether than an accepting (non-re-entering) receiver with the same credit receives from the same number of sequential anchor calls (C-SEQ)",
    measurement: `receiver ether balance before and after the attack call (re-entry depth ${REENTRY_DEPTH}) and before and after ${REENTRY_DEPTH + 1} sequential anchor calls by an accepting receiver; the counts of re-entrant calls that completed and that reverted`,
    threshold: "re-entrant total > sequential total (strictly, in wei), with >= 1 completed re-entrant call. effectTier loss when the re-entrant total also exceeds the attacker's own credit, else state_change" },
};

export type ControlId2 = "C-NOOP" | "C-HONEST" | "C-SEQ";
export type TemplateDef2 = Omit<TemplateDef, "controls"> & { controls: ControlId2[] };
export const TEMPLATES_2: Readonly<Record<string, TemplateDef | TemplateDef2>> = {
  ...TEMPLATES,
  "T-RE-CALLBACK@1": { id: "T-RE-CALLBACK@1", classes: ["reentrancy"], primary: "O-REENTER@1", secondary: [], controls: ["C-NOOP", "C-HONEST", "C-SEQ"], useAs: "evidence",
    applicability: "the constructor has no inputs; the anchor is a single (not overloaded), non-view external function whose inputs the argument policy covers; at least one OTHER payable function whose inputs the policy covers exists (to create a credit)",
    setup: `vm.warp(${BLOCK_TIMESTAMP}); deploy as deployer; credit strategy (the frozen T-UC-SEND@1 strategy, with the argument policy): for every credit function P in ABI order, the receiver calls P with 1 ether, then the honest account calls P with 2 ether`,
    attack: `the receiver, armed with its own anchor call data, calls the anchor (value 0); on each ether receipt its receive/fallback re-enters the anchor with the same call data (value 0, all gas), up to ${REENTRY_DEPTH} times; a reverting re-entrant call is caught and counted, never propagated`,
    witness: "the attack call reverted while an accepting receiver's identical call succeeded (C-HONEST), or a re-entrant call reverted while the attack call completed",
    outcomes: [
      "not deployed, a broken observation pair or two runs that differ -> inconclusive harness_failed / non_deterministic",
      "an accepting receiver with the same credit is not paid by one anchor call (C-HONEST) -> inconclusive attack_not_executed (no value path)",
      "the armed receiver gains ether without any anchor call (C-NOOP) -> inconclusive oracle_fires_in_control",
      "the attack call reverted (witness: C-HONEST succeeded) -> weakens mechanism_rejected_by_contract",
      "no re-entrant call completed and at least one reverted -> weakens mechanism_rejected_by_contract",
      "no re-entrant call completed and none reverted (no callback reached the receiver with enough gas) -> weakens consequence_not_demonstrated",
      "O-REENTER fires -> supports (tier loss when the receiver also got more than its own credit, else state_change)",
      "otherwise (re-entry completed, no extra value moved) -> weakens consequence_not_demonstrated",
    ] },
};

/** the frozen allow-list plus `warp`, used once with the fixed BLOCK_TIMESTAMP */
export const CHEATCODE_ALLOW_2 = [...CHEATCODE_ALLOW, "warp"] as const;
export const TEMPLATE_AUTHOR_2 = { id: "template-reproducer", version: "2-candidate", analysisFamily: "template-rules", method: "preregistered-templates-over-compiler-abi" } as const;

export const REGISTRY_2_SHA256 = createHash("sha256").update(JSON.stringify({ ACTORS, FUNDING_WEI, ORACLES_2, TEMPLATES_2, CHEATCODE_ALLOW_2, TEMPLATE_AUTHOR_2, REENTRY_DEPTH, BLOCK_TIMESTAMP, ARGUMENT_POLICY_2, FROZEN_FILES_SHA256 })).digest("hex");
export const oracleVersionTag2 = () => `oracle-${REGISTRY_2_SHA256.slice(0, 12)}`;

/** sha256 over the candidate's three source files (this registry, its author, its derivation), as they are on disk */
export function preregistrationDigest2(): string {
  const ext = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  const h = createHash("sha256");
  for (const f of ["registry-2", "template-author-2", "derive-2"]) h.update(`${f}\n`).update(readFileSync(fileURLToPath(new URL(`./${f}${ext}`, import.meta.url))));
  return h.digest("hex");
}
