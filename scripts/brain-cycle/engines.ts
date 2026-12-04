/**
 * The daily cycle's engine registry (proposal brain-engine-improvement-1, stage 2, step 2.2).
 *
 * Not a new registry: a fixed view of the five Library-study engines over the records that already define them. Ids and step keys come
 * from the Brain's engine list (apps/api/src/brain/engines.ts), claimed classes from the capability declarations
 * (apps/api/src/engine/capabilities.ts, unchanged) or, for Weirdness, from its preregistered rule classes (engine/weirdness/rules.ts).
 * What this file adds is only what the cycle needs to fill one cell per (entry, engine): the applicability test, the inputs, the time
 * cap and whether the engine executes in the cycle yet.
 */
import { ENGINES as BRAIN_ENGINES } from "../../apps/api/src/brain/engines.js";
import { capabilityById, SLITHER_VERSION } from "../../apps/api/src/engine/capabilities.js";
import { RULE_CLASS, RULES_SHA256, WEIRDNESS_IDENTITY } from "../../apps/api/src/engine/weirdness/rules.js";
import { REGISTRY_SHA256, TEMPLATES } from "../../apps/api/src/engine/reproduction/registry.js";
import { STRUCTURAL_LABEL } from "../library/build.js";
import { APEX_CYCLE_LIMITS } from "./apex.js";
import { FOUNDRY_CYCLE_TIMEOUT_MS } from "./foundry.js";

export const ENGINE_REGISTRY_VERSION = "brain-cycle-engines/2";
export const ENGINE_IDS = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

export interface RegistryEntry {
  id: EngineId;
  name: string;
  /** the exact version string written into every cell and raw record of this engine */
  version: string;
  /** the Brain engine (brain/engines.ts) and capability (capabilities.ts) this entry is a view of */
  brain_engine: string; capability: string | null;
  /** classes the engine claims, copied from their definitions; never edited here */
  classes: string[];
  /** in words: which Library versions it applies to */
  applies_to: string;
  inputs: string[];
  /** per run, in milliseconds; null for in-process engines, which the cycle cannot interrupt (stated, never hidden) */
  time_cap_ms: number | null;
  time_cap_note: string;
  /** "yes" or the fixed `not_run` reason every cell gets until the stage that enables it */
  executes: "yes" | "not_enabled_yet";
  enabled_from: string;
}

const brain = (id: string): string => { const e = BRAIN_ENGINES.find((x) => x.id === id); if (!e) throw new Error(`engine registry: the Brain has no engine ${id}`); return e.id; };

export const SLITHER_TIME_CAP_MS = 300_000;

export const ENGINE_REGISTRY: readonly RegistryEntry[] = [
  { id: "structural", name: "Structural Analysis", version: STRUCTURAL_LABEL, brain_engine: brain("structural"), capability: "solidity-structural-specialists",
    classes: [...capabilityById("solidity-structural-specialists").classes], applies_to: "every Library version with Solidity source", inputs: ["the version's Solidity source"],
    time_cap_ms: null, time_cap_note: "in-process parser, no cap (milliseconds per file)", executes: "yes", enabled_from: "stage 1" },
  { id: "slither", name: "Slither", version: `slither@${SLITHER_VERSION}`, brain_engine: brain("slither"), capability: "slither",
    classes: [...capabilityById("slither").classes], applies_to: "every Library version with Solidity source, when the tools image is verified", inputs: ["the version's Solidity source", "the verified tools image (Slither, solc)"],
    time_cap_ms: SLITHER_TIME_CAP_MS, time_cap_note: "per run, in the sandbox with no network", executes: "yes", enabled_from: "stage 1" },
  { id: "weirdness", name: "Weirdness", version: `${WEIRDNESS_IDENTITY.id}@${WEIRDNESS_IDENTITY.version} rules ${RULES_SHA256.slice(0, 12)}`, brain_engine: brain("weirdness"), capability: null,
    classes: [...new Set(Object.values(RULE_CLASS))].sort(), applies_to: "every Library version with Solidity source (questions, never findings; development only)",
    inputs: ["the version's Solidity source", "its protocol and shared models, built offline"], time_cap_ms: null, time_cap_note: "in-process rules, no cap (milliseconds per file)", executes: "yes", enabled_from: "stage 2" },
  { id: "apex", name: "APEX", version: "apex-shadow/1", brain_engine: brain("apex"), capability: null, classes: [],
    applies_to: "every Library version with Solidity source (measurement only: every violation is unvalidated)", inputs: ["the version's Solidity source"],
    time_cap_ms: APEX_CYCLE_LIMITS.softWallMs, time_cap_note: `in-process, bounded by ${APEX_CYCLE_LIMITS.maxTransitions} transitions and a ${APEX_CYCLE_LIMITS.softWallMs / 1000} s soft wall per contract`, executes: "yes", enabled_from: "stage 3" },
  { id: "foundry", name: "Foundry", version: `foundry-forge@${capabilityById("foundry-forge").version} templates ${REGISTRY_SHA256.slice(0, 12)}`, brain_engine: brain("foundry"), capability: "foundry-forge",
    classes: [...new Set(Object.values(TEMPLATES).flatMap((t) => t.classes))].sort(),
    applies_to: "versions where Structural, Slither or APEX left a lead a frozen template covers, and the fixed twin of each; needs the verified tools image", inputs: ["the leads' anchors (contract, function, class) and nothing else of the lead", "the version's Solidity source", "the frozen templates", "the verified tools image (forge, forge-std, solc)"],
    time_cap_ms: FOUNDRY_CYCLE_TIMEOUT_MS, time_cap_note: "per forge run, in the sandbox with no network; two runs per anchor", executes: "yes", enabled_from: "stage 3" },
];

export const registryEntry = (id: EngineId): RegistryEntry => ENGINE_REGISTRY.find((e) => e.id === id)!;
