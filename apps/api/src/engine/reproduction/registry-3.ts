import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ACTORS, ARGUMENT_POLICY_2, BLOCK_TIMESTAMP, CHEATCODE_ALLOW_2, FUNDING_WEI, ORACLES_2, REENTRY_DEPTH, TEMPLATES_2, type TemplateDef, type TemplateDef2 } from "./registry-2.js";

/**
 * CANDIDATE registry 3 (B10, constructor arguments; TSK approved). DRAFT: eval/brief/B10/README-3.md. Used ONLY by the candidate path
 * candidate-3.ts (and its tests and the qualification driver eval/brief/B10/qualify-3.ts). Nothing in production, the workflow steps,
 * the frozen brain cycle or the registry-2 path imports it.
 *
 * It re-exports registry 2 unchanged (and through it the frozen registry) and adds ONE template, T-RE-CALLBACK@2: T-RE-CALLBACK@1 with
 * the same oracle (O-REENTER@1), the same controls (C-HONEST, C-SEQ), the same credit strategy, attack, depth, timestamp, argument policy
 * and derivation; the ONLY change is that a constructor whose inputs the pre-registered constructor-argument policy below covers is
 * deployed with those arguments (ABI-encoded after the original creation bytecode), where @1 abstained `unsupported_by_model`.
 *
 * The constructor-argument policy uses the constructor's ABI TYPES only: never a name, a value or anything else from the target's source.
 */
export { ACTORS, ARGUMENT_POLICY_2, BLOCK_TIMESTAMP, CHEATCODE_ALLOW_2, FUNDING_WEI, ORACLES_2, REENTRY_DEPTH, TEMPLATES_2 };
export type { TemplateDef, TemplateDef2 };

/**
 * the sha256 of the frozen files, and of the registry-2 files the B10 qualification (8354594 / 201b983) pinned, as they are at
 * claude/b10-registry2 201b983; a test re-hashes them. Registry 3 is only meaningful beside exactly these bytes.
 */
export const FROZEN_FILES_SHA256_3: Readonly<Record<string, string>> = {
  "apps/api/src/engine/reproduction/registry.ts": "d2892f32c31d5196079ca0d13e4209ba054cea791e3e2a4cbd4097159ad42ef1",
  "apps/api/src/engine/reproduction/template-author.ts": "db9907ae41a7243f7503be2b3803717ad9ae86d1c1d8e8652f1f797c8ff0362e",
  "apps/api/src/engine/reproduction/derive.ts": "9df891232eb04ccc5f94588fbf9343983e1e63fe3e5ea9e76e458e65f6165a38",
  "apps/api/src/engine/reproduction/run-template.ts": "07e0de51836363889426a571e7285b32947e712e7b12116182a66b2cfb103184",
  "apps/api/src/engine/tools/foundry.ts": "86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35",
  "scripts/brain-cycle/foundry.ts": "8bc325d7bf24cb668ae2b847beec95a57ffbf1b36fe6c5a86aa92fa2cfec0c5a",
  "scripts/brain-cycle/cells.ts": "0bff0a1d4a2819f39d0aeabe9f353a6dc7776b22d589218580410cd3da351647",
  "scripts/brain-cycle/apex.ts": "eab8603dbee8edaffd7d0d9d4d79097ce0c8df86aaf92767baf476cd1fbe3a93",
  "scripts/brain-cycle/experiments.ts": "d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0",
  "scripts/brain-cycle/prereg/stage3-experiments-1.frozen.json": "3d6da0dbe723c54179a237f6d9d11ac29d50e607626dd973b5f3f157dbc36a17",
  "scripts/brain-cycle/prereg/stage4-experiments-1.frozen.json": "a93c69c9b20250becdf35f8516c1c86a58099230aaac9c68581d914394c5f1c7",
  "scripts/brain-cycle/prereg/stage5-experiments-1.frozen.json": "e95f4f87877b0968d435c6b30c6571d2a8f6ed95b078cf954d10c028d7ad8bfc",
  "apps/api/src/engine/reproduction/registry-2.ts": "2ac02f67686c4ee8bc8b0210c6ff1540d63b5086632323e418cf857bb47cb000",
  "apps/api/src/engine/reproduction/template-author-2.ts": "3a4973bdec015fd616919a180fdb9b6cc295a679dc302eaa5a88d6810ce5357c",
  "apps/api/src/engine/reproduction/derive-2.ts": "1697637cbedf8ec32450ce049deef00c688744e91f9f87a47f8575a3e33afb74",
  "apps/api/src/engine/reproduction/candidate-2.ts": "7030c4d78dafe96d56bfd81a1787dd9ccd0a74c9235b65eb8e52bc6fedd63b25",
  "scripts/brain-cycle/foundry-2.ts": "96cb26d2c9d7ed4c7917440a43eb3cab68080919b0d5bfc60c09080df812ef95",
};

/** the fixed string a `string` constructor parameter receives */
export const CTOR_STRING = "x";
/** the fixed value every uintN / intN constructor parameter receives */
export const CTOR_INT = 1;
/**
 * The constructor-argument policy (fixed before any run; types only). Deterministic, the same for every contract, in the APEX opt-in's
 * spirit (docs/apex-constructor-optin.md: deterministic, documented, every argument recorded, anything not covered refused), but its
 * own values (a "fixed small value" for integers, as TSK specified).
 */
export const CONSTRUCTOR_ARGUMENT_POLICY_3 = `address (and address payable, contract and interface types, which the ABI gives as address)=the deployer ${ACTORS.deployer} (never the attacker or a receiver); uintN,intN=${CTOR_INT}; bool=true; bytesN=0x01 repeated; string="${CTOR_STRING}"; anything else (bytes, arrays, tuples/structs, function types): abstain unsupported_by_model. Deployed with value 0, as @1. Never derived from the target's source beyond the ABI types`;

export const RE_TEMPLATE_ID_1 = "T-RE-CALLBACK@1";
export const RE_TEMPLATE_ID_3 = "T-RE-CALLBACK@2";
const T1 = TEMPLATES_2[RE_TEMPLATE_ID_1] as TemplateDef2;

export const TEMPLATES_3: Readonly<Record<string, TemplateDef | TemplateDef2>> = {
  ...TEMPLATES_2,
  [RE_TEMPLATE_ID_3]: { ...T1, id: RE_TEMPLATE_ID_3,
    applicability: "the constructor has no inputs, or every constructor input is covered by the constructor-argument policy; the anchor is a single (not overloaded), non-view external function whose inputs the argument policy covers; at least one OTHER payable function whose inputs the policy covers exists (to create a credit)",
    setup: `vm.warp(${BLOCK_TIMESTAMP}); deploy as deployer (constructor arguments, if any, from the constructor-argument policy, ABI-encoded after the original creation bytecode; value 0); credit strategy (the frozen T-UC-SEND@1 strategy, with the argument policy): for every credit function P in ABI order, the receiver calls P with 1 ether, then the honest account calls P with 2 ether` },
};

export const TEMPLATE_AUTHOR_3 = { id: "template-reproducer", version: "3-candidate", analysisFamily: "template-rules", method: "preregistered-templates-over-compiler-abi" } as const;

export const REGISTRY_3_SHA256 = createHash("sha256").update(JSON.stringify({ ACTORS, FUNDING_WEI, ORACLES_2, TEMPLATES_3, CHEATCODE_ALLOW_2, TEMPLATE_AUTHOR_3, REENTRY_DEPTH, BLOCK_TIMESTAMP, ARGUMENT_POLICY_2, CONSTRUCTOR_ARGUMENT_POLICY_3, CTOR_INT, CTOR_STRING, FROZEN_FILES_SHA256_3 })).digest("hex");
export const oracleVersionTag3 = () => `oracle-${REGISTRY_3_SHA256.slice(0, 12)}`;

/**
 * sha256 over the candidate's source files as they are on disk: registry 3, its author and its derivation, and the registry-2 registry,
 * author and derivation they build on (the @2 harness is the @1 harness plus the constructor arguments)
 */
export function preregistrationDigest3(): string {
  const ext = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
  const h = createHash("sha256");
  for (const f of ["registry-3", "template-author-3", "derive-3", "registry-2", "template-author-2", "derive-2"]) h.update(`${f}\n`).update(readFileSync(fileURLToPath(new URL(`./${f}${ext}`, import.meta.url))));
  return h.digest("hex");
}
