/**
 * The library's vulnerability classes and how each source's labels map onto them. Fixed here, before the first study ran; a change is a
 * new rule version, never an edit that re-labels existing entries silently.
 */
import type { Engine, Outcome } from "./types.js";

export const CLASS_RULES_VERSION = "library-classes/2026-12-03";

export const LIBRARY_CLASSES = [
  "reentrancy", "access-control", "initializer", "unchecked-call", "arithmetic", "price-manipulation", "token-accounting", "business-logic",
  "arbitrary-call", "input-validation", "signature-replay", "bad-randomness", "denial-of-service", "front-running", "time-manipulation",
  "short-addresses", "other", "unclassified",
] as const;
export type LibraryClass = (typeof LIBRARY_CLASSES)[number];

/** SmartBugs-curated (DASP) category -> library class. One category per file at the pinned commit. */
export const SMARTBUGS_CLASS: Readonly<Record<string, LibraryClass>> = {
  reentrancy: "reentrancy", access_control: "access-control", arithmetic: "arithmetic", unchecked_low_level_calls: "unchecked-call",
  bad_randomness: "bad-randomness", denial_of_service: "denial-of-service", front_running: "front-running", time_manipulation: "time-manipulation",
  short_addresses: "short-addresses", other: "other",
};

/**
 * DeFiHackLabs incident title -> library class, by the FIRST matching rule over the first 200 characters of the title text after the
 * protocol name. Extracted and unchecked (tier T3): a keyword is not a root-cause analysis. Unmatched titles are `unclassified`.
 */
export const DFHL_CLASS_RULES: ReadonlyArray<readonly [RegExp, LibraryClass]> = [
  [/re-?entr/i, "reentrancy"],
  [/signature|replay|ecrecover|permit\b|nonce/i, "signature-replay"],
  [/price manipulation|oracle|spot price|twap|price.{0,20}manipulat|manipulat.{0,20}price/i, "price-manipulation"],
  [/access control|unprotected|unauthori[sz]ed|lack of (?:access|auth|permission)|missing (?:access|auth|permission)|no (?:access|auth|permission)|onlyowner|privilege|ownership|anyone can/i, "access-control"],
  [/initiali[sz]/i, "initializer"],
  [/arbitrary[- ](?:external )?call|arbitrary call|unverified call|untrusted call|calldata injection/i, "arbitrary-call"],
  [/overflow|underflow|precision|rounding|truncat|wrap/i, "arithmetic"],
  [/reflection|fee-on-transfer|deflationary|skim|burn.{0,40}pair|pair.{0,40}burn|sync\b|reward accounting|accounting/i, "token-accounting"],
  [/validation|unchecked input|input check|lack of check|missing check|insufficient check|unchecked (?:user|param)/i, "input-validation"],
  [/business logic|logic flaw|logic error|logic bug|incorrect (?:calculation|reward|logic)|miscalculat/i, "business-logic"],
  [/random/i, "bad-randomness"],
  [/front-?run|sandwich/i, "front-running"],
];
export function dfhlClass(titleAfterName: string): LibraryClass {
  const t = titleAfterName.slice(0, 200);
  for (const [re, c] of DFHL_CLASS_RULES) if (re.test(t)) return c;
  return "unclassified";
}

/**
 * Real-pair labels (Q-017 dev pairs and the N-12 held-out manifest) that differ from the canonical library class. The library class is
 * canonical; a pair label is read through this table. Additive: no existing entry is re-labelled (Grok, thread 0bd36050 #17.6).
 */
export const PAIR_CLASS_ALIASES: Readonly<Record<string, LibraryClass>> = { signature: "signature-replay" };
export const canonicalClass = (label: string): string => PAIR_CLASS_ALIASES[label] ?? label;

/**
 * Which engine classes count as DETECTING a library class (contract-level unit, as the Layer 1 scorer: eval/layer1/score.ts). A class with
 * no engine class is one no engine claims; its vulnerable versions are always `missed`.
 */
export const ENGINE_CLASSES: Readonly<Record<Engine, Readonly<Partial<Record<LibraryClass, readonly string[]>>>>> = {
  structural: {
    reentrancy: ["reentrancy"], "access-control": ["access-control", "tx-origin", "delegatecall", "selfdestruct", "initializer"],
    initializer: ["initializer"], "unchecked-call": ["unchecked-call"],
  },
  slither: {
    reentrancy: ["reentrancy"], "access-control": ["access-control", "tx-origin", "delegatecall", "selfdestruct"],
    "unchecked-call": ["unchecked-call"], "bad-randomness": ["weak-randomness"],
  },
};
export const enginesClaiming = (c: string): Engine[] => (["structural", "slither"] as const).filter((e) => (ENGINE_CLASSES[e][c as LibraryClass] ?? []).length > 0);

/** detected / missed on a vulnerable version; quiet / false-alarm on a fixed one. */
export function outcomeOf(engine: Engine, libraryClass: string, version: "vulnerable" | "fixed", raised: readonly string[]): Outcome {
  const hit = (ENGINE_CLASSES[engine][libraryClass as LibraryClass] ?? []).some((c) => raised.includes(c));
  return version === "vulnerable" ? (hit ? "detected" : "missed") : hit ? "false-alarm" : "quiet";
}

/** eval/dev-pool/POOL.md §1: the first hex digit of sha256(lowercase owner/repository) splits development (0-7) from blind-reserved (8-f). */
export function repositoryHalf(sha256Hex: string): "development" | "blind-reserved" {
  return parseInt(sha256Hex[0] ?? "f", 16) <= 7 ? "development" : "blind-reserved";
}
