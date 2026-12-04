/**
 * Versioned candidate improvements (Stage 3F). Each is MEASUREMENT ONLY: nothing here changes an engine, the cycle's cells, a mapping
 * the engines use or a frozen template. A candidate is compared against its frozen baseline by experiments.ts under the preregistration
 * scripts/brain-cycle/prereg/stage3-experiments-1.json, and promotion is the owner's decision alone.
 *
 * apex-gift-filter/c1  a filter over APEX's recorded violations (E-C1)
 * slither-class-map/c1 extra detector-to-class mappings, derived mechanically on the development half (E-C2)
 * T-AC-ROLE@2-candidate already exists (apps/api/src/engine/reproduction/candidate-ac-role-2.ts) and is only run here (E-C3)
 */
import { SLITHER_DETECTOR_CLASS } from "../../apps/api/src/engine/capabilities.js";
import type { ApexViolation } from "./apex.js";

export const GIFT_FILTER_C1 = { id: "apex-gift-filter/c1", rule: "an actor-value violation is reclassified when a step of its minimised path is taken by an actor other than `attacker` and that step's call passes `attacker` as an argument" } as const;
/** true when c1 reclassifies the violation (it is then not raised) */
export function giftFilterC1(v: Pick<ApexViolation, "candidate" | "path">): boolean {
  if (!v.candidate.startsWith("actor-value")) return false;
  return v.path.some((s) => s.actor !== "attacker" && /\(([^)]*\b)?attacker\b/.test(s.call));
}

export const SLITHER_MAP_C1 = { id: "slither-class-map/c1", min_versions: 2, min_share: 0.2, specificity: 2 } as const;
export interface MapRow { detector: string; class: string; versions: number; class_versions: number; share: number; other_share: number }
/**
 * The derivation rule of E-C2, applied to development versions only. `versions`: each dev vulnerable version where Slither ran, with its
 * Library class and the set of detectors that fired. Detectors already mapped are never touched.
 */
export function deriveSlitherMapC1(versions: ReadonlyArray<{ class: string; detectors: ReadonlySet<string> }>): MapRow[] {
  const byClass = new Map<string, number>(); for (const v of versions) byClass.set(v.class, (byClass.get(v.class) ?? 0) + 1);
  const detectors = [...new Set(versions.flatMap((v) => [...v.detectors]))].filter((d) => !SLITHER_DETECTOR_CLASS[d]).sort();
  const out: MapRow[] = [];
  for (const d of detectors) {
    let best: MapRow | null = null;
    for (const [c, n] of [...byClass].sort(([a], [b]) => a.localeCompare(b))) {
      const k = versions.filter((v) => v.class === c && v.detectors.has(d)).length;
      const others = versions.filter((v) => v.class !== c && v.detectors.has(d)).length; const nOthers = versions.length - n;
      const row = { detector: d, class: c, versions: k, class_versions: n, share: k / n, other_share: nOthers ? others / nOthers : 0 };
      if (!best || row.share > best.share) best = row;
    }
    if (best && best.versions >= SLITHER_MAP_C1.min_versions && best.share >= SLITHER_MAP_C1.min_share && best.share >= SLITHER_MAP_C1.specificity * best.other_share) out.push(best);
  }
  return out;
}
