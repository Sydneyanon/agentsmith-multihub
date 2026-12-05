/**
 * The Forge's weakness sources: the committed scoring results it reads, by registry (Grok, thread 6d3b380c #10-12). A new result
 * becomes a source by adding one line here and its generated module; sources.test.ts globs eval/ for scoring results and fails while
 * any is unregistered, so a result cannot exist without the Forge seeing it. Dev data only: nothing here reads the held-out set.
 */
import { REAL_MISSES, REAL_MISSES_META } from "./real-misses.generated.js";

export type MissReason = "did_not_run" | "file_level_only" | "unmapped_detector_fired" | "flagged_without_class" | "no_capability";
export interface RealMiss {
  id: string; project: string; class: string; title: string; function: string; pragma: string; reason: MissReason;
  closest: { engines: string[]; why: string }; needed_capability: string; route: "N-30" | "function-attribution" | "engine-candidate"; engines: Record<string, string>;
}
export interface RealMisses {
  schema: string; data_kind: "dev"; heldout: false; inputs: Record<string, string>; n: number; missed: number; by_reason: Record<string, number>;
  no_capability_groups: Array<{ needed_capability: string; class: string; count: number; claimed_by: string[]; misses: string[] }>; n30: string[]; function_attribution: string[]; misses: RealMiss[];
}

export interface ScoringSource { id: string; kind: "real-pair-misses"; path: string; sha256: string; data_kind: "dev"; read_by: string }
/** Every scoring result the Forge reads. `path` is the committed file; `sha256` is the generated module's copy of it. */
export const SCORING_SOURCES: readonly ScoringSource[] = [
  { id: "P1-real-pairs", kind: "real-pair-misses", path: REAL_MISSES_META.path, sha256: REAL_MISSES_META.sha256, data_kind: "dev", read_by: "weaknesses() W5 capability gaps, W6 mapping, W7 location" },
];
/** Glob patterns (relative to the repository root) that name a scoring result; sources.test.ts holds every match registered. */
export const SCORING_RESULT_GLOBS = ["eval/brief/*/misses.json"] as const;

export const realMisses = (): RealMisses => REAL_MISSES;
