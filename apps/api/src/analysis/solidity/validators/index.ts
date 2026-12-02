import type { ProgramIndex } from "../index.js";
import type { ConditionVerdict, LeadLocator, ModelInput } from "./common.js";
import { DIVIDE_BEFORE_MULTIPLY_CONDITION, validateDivideBeforeMultiply } from "./divide-before-multiply.js";
import { LOCKED_ETHER_CONDITION, validateLockedEther } from "./locked-ether.js";
import { MISSING_ZERO_CHECK_CONDITION, validateMissingZeroCheck } from "./missing-zero-check.js";
import { REENTRANCY_GAS_STIPEND_CONDITION, validateReentrancyGasStipend } from "./reentrancy-gas-stipend.js";
import { STRICT_EQUALITY_CONDITION, validateStrictEquality } from "./strict-equality.js";
import { UNINITIALIZED_STATE_CONDITION, validateUninitializedState } from "./uninitialized-state.js";

export type { ConditionVerdict, LeadLocator, ModelInput } from "./common.js";

/**
 * The CONDITION VALIDATORS: deterministic evaluators for hypothesis classes no other evaluator examines (and, for reentrancy, one
 * decidable condition the reentrancy execution validator does not test). Each tests a FALSIFIABLE CONDITION BEYOND THE DETECTOR'S OWN
 * TRIGGER (its `condition`), never the detector's pattern again: re-detecting the same syntax would be the same claim seen twice.
 * It SUPPORTS only when that extra condition holds, WEAKENS when it is decidably false, and ABSTAINS (inconclusive) with the precise
 * reason otherwise. None ever writes `contradicts`.
 *
 * Identity. Every validator is `<id>@<version>`, and the version carries the first 16 hex digits of its RULE HASH: the sha256 of the
 * exact source text of its rule file and of common.ts (validators/rule-hash.test.ts recomputes it from the files and fails when the code
 * changes without this table changing), so a recorded version label tracks the behaviour that produced it.
 *
 * Family. They read the code through the AgentSmith parser and the shared protocol model (read by hash, re-hashed by the challenge
 * stage before use): analysis family `agentsmith-solidity-parser` (analysis-identity.ts), method `model-condition-rules`. On a Slither
 * lead they are cross-family; on a structural specialists' lead they are SAME-family, and the tier rules count them as corroboration only.
 */
export const CONDITION_VALIDATOR_METHOD = "model-condition-rules";
export const CONDITION_VALIDATOR_SCHEMA = "agentsmith-condition-validator/1" as const;

type Validate = (ix: ProgramIndex, model: ModelInput, lead: LeadLocator) => ConditionVerdict;
export type ConditionValidator = { id: string; ruleVersion: string; ruleSha256: string; file: string; classes: readonly string[]; condition: string; validate: Validate; neverSupports?: true };

/** rule hashes: sha256(common.ts text + "\n\u0000\n" + <rule file> text), pinned here and checked by validators/rule-hash.test.ts */
export const RULE_SHA256: Readonly<Record<string, string>> = {
  "strict-equality.ts": "01ab8ad4be3a03ab357092ffcd622f80dc0247b1e803e9f4b932ffd8f68cdc4d",
  "missing-zero-check.ts": "231fd52cf45f9afa725f4c1ba4b772dbd36baa71f7bf8ba6fb6720afc538d468",
  "divide-before-multiply.ts": "24d49a5fa8757bfaf941eb6eb14d321c7f86af3fe628db773a85d0332b1e4cf8",
  "locked-ether.ts": "ec3f823ab10e1042b4ec61534de54dab01b445be6120b2e8119ec1e4e1c16b2c",
  "uninitialized-state.ts": "58e02e321f25abb7f666ab90031f5f3cb68b1e504e6f7cfe5ba1d115a75384bf",
  "reentrancy-gas-stipend.ts": "1f5ee05df737c19f74d2c5ed3db3700b39a3dae60280042c978822f5b5d66144",
};
const v = (id: string, file: string, classes: readonly string[], condition: string, validate: Validate, neverSupports?: true): ConditionValidator =>
  ({ id, ruleVersion: "1", ruleSha256: RULE_SHA256[file]!, file, classes, condition, validate, ...(neverSupports ? { neverSupports } : {}) });

export const CONDITION_VALIDATORS: readonly ConditionValidator[] = [
  v("condition-validator-strict-equality", "strict-equality.ts", ["strict-equality"], STRICT_EQUALITY_CONDITION, validateStrictEquality),
  v("condition-validator-missing-zero-check", "missing-zero-check.ts", ["missing-zero-check"], MISSING_ZERO_CHECK_CONDITION, validateMissingZeroCheck),
  v("condition-validator-divide-before-multiply", "divide-before-multiply.ts", ["divide-before-multiply"], DIVIDE_BEFORE_MULTIPLY_CONDITION, validateDivideBeforeMultiply),
  v("condition-validator-locked-ether", "locked-ether.ts", ["locked-ether"], LOCKED_ETHER_CONDITION, validateLockedEther),
  v("condition-validator-uninitialized-state", "uninitialized-state.ts", ["uninitialized-state"], UNINITIALIZED_STATE_CONDITION, validateUninitializedState),
  v("condition-validator-reentrancy-gas-stipend", "reentrancy-gas-stipend.ts", ["reentrancy"], REENTRANCY_GAS_STIPEND_CONDITION, validateReentrancyGasStipend, true),
];
/** the recorded version: `<rule version>+r<first 16 hex of the rule hash>` */
export const conditionValidatorVersion = (x: ConditionValidator): string => `${x.ruleVersion}+r${x.ruleSha256.slice(0, 16)}`;
export const conditionValidatorsFor = (cls: string): ConditionValidator[] => CONDITION_VALIDATORS.filter((x) => x.classes.includes(cls));
/** classes that have a condition validator and NO other evaluator (reentrancy has the execution validator besides) */
export const CONDITION_ONLY_CLASSES: ReadonlySet<string> = new Set(CONDITION_VALIDATORS.flatMap((x) => x.classes).filter((c) => c !== "reentrancy"));

export type ConditionResult = { validator: string; version: string; rule_sha256: string; schema: typeof CONDITION_VALIDATOR_SCHEMA; condition: string; model_sha256: string | null } & ConditionVerdict;
/** Runs one validator. Without the shared model (read by hash by the challenge stage) it ABSTAINS: its facts come from that model. */
export function runConditionValidator(x: ConditionValidator, ix: ProgramIndex, model: ModelInput | null, lead: LeadLocator): ConditionResult {
  const base = { validator: x.id, version: conditionValidatorVersion(x), rule_sha256: x.ruleSha256, schema: CONDITION_VALIDATOR_SCHEMA, condition: x.condition, model_sha256: model?.sha256 ?? null };
  if (!model) return { ...base, outcome: "inconclusive", reason: "the shared protocol model was not provided to this challenge (it is read by hash by the research run's challenge stage); this validator reads its facts from it", anchors: [], facts: [] };
  const r = x.validate(ix, model, lead);
  // a validator that never supports by design cannot be made to (defence in depth against a future edit)
  if (x.neverSupports && r.outcome === "supports") return { ...base, outcome: "inconclusive", reason: `refused: ${x.id} never supports by design (${r.reason})`, anchors: [], facts: r.facts };
  return { ...base, ...r };
}
