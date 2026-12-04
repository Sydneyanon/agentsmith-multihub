/**
 * Structured hypotheses (Stage 3D). A hypothesis is generated only from a detected weakness (brain.ts WEAKNESS_RULES) by the fixed
 * catalogue below, and always has the ten fields the owner set: weakness, evidence, engines affected, suspected reason, proposed
 * improvement, experiment, baseline, vulnerable and fixed examples, expected outcome, preregistered success and failure criteria.
 *
 * A hypothesis is not knowledge. Its status says where it stands: `proposed` (no experiment built; criteria not registered), `registered`
 * (an experiment and its criteria are in the preregistration file, not yet graded), or the graded result. Generating one never counts as
 * learning; a lesson is recorded only from a graded result that Sentinel did not reject (lessons.ts).
 */
import type { Unit, Weakness } from "./brain.js";
import type { Grade } from "./experiments.js";

export const HYPOTHESIS_RULES_VERSION = "brain-hypotheses/1";
/** the frozen author's reason for the abstention E-C3 targets (template-author.ts, unchanged) */
export const CANDIDATE_TAKES_PARAMS = "the anchor takes parameters (T-AC-ROLE@1 calls no-input anchors only)";

export interface Hypothesis {
  id: string;
  weakness: string; weakness_ids: string[];
  evidence: { summary: string; cells: string[] };
  engines_affected: string[];
  suspected_reason: string;
  proposed_improvement: string;
  experiment: string | null;
  baseline: string;
  examples: { vulnerable: string[]; fixed: string[] };
  expected_outcome: string;
  criteria: { registered_in: string | null; success: string; failure: string; insufficient: string | null };
  status: "proposed" | "registered" | "graded: pass" | "graded: fail" | "graded: insufficient" | "not run";
  /** the graded result, when there is one; null otherwise */
  result: { grade: Grade["result"]; why: string } | null;
}

const PREREG = "scripts/brain-cycle/prereg/stage3-experiments-1.json";
const exp = (doc: PreregDoc | null, id: string) => doc?.experiments.find((e) => e.id === id) ?? null;
export interface PreregDoc { experiments: Array<{ id: string; hypothesis: string; candidate: string; pass: string; fail: string; insufficient: string }> }

export function generateHypotheses(weaknesses: readonly Weakness[], units: readonly Unit[], prereg: PreregDoc | null, grades: readonly Grade[]): Hypothesis[] {
  const out: Hypothesis[] = []; const used = new Set<string>();
  const ws = (pred: (w: Weakness) => boolean) => weaknesses.filter(pred);
  const ex = (pred: (u: Unit) => boolean, n = 5) => units.filter(pred).slice(0, n).map((u) => u.key);
  const graded = (h: Omit<Hypothesis, "status" | "result">): Hypothesis => {
    const g = grades.find((x) => x.hypothesis === h.id);
    const status: Hypothesis["status"] = !h.experiment ? "proposed" : !g ? "registered" : g.result === "not_run" ? "not run" : `graded: ${g.result}`;
    return { ...h, status, result: g ? { grade: g.result, why: g.why } : null };
  };
  const registered = (id: string, fallback: Hypothesis["criteria"]): Hypothesis["criteria"] => { const e = exp(prereg, id); return e ? { registered_in: PREREG, success: e.pass, failure: e.fail, insufficient: e.insufficient } : fallback; };

  // APEX raises value violations on fixed versions
  const apexFp = ws((w) => w.engine === "apex" && (w.kind === "W-FIXED-FIRES" || w.kind === "W-NO-SEPARATION"));
  if (apexFp.length) {
    apexFp.forEach((w) => used.add(w.id));
    out.push(graded({ id: "H-APEX-GIFT", weakness: "APEX raises value violations on fixed versions and does not separate a bug from its fix", weakness_ids: apexFp.map((w) => w.id),
      evidence: { summary: apexFp.map((w) => w.summary).join("; "), cells: [...new Set(apexFp.flatMap((w) => w.evidence))] }, engines_affected: ["apex"],
      suspected_reason: "the actor-value invariant ('the attacker never receives more ether than it sent') also breaks when another actor deliberately gives the attacker value (it names the attacker as beneficiary, then the attacker collects). A fix that guards the attacker's own path does not remove such gifts, so APEX fires on both versions.",
      proposed_improvement: "apex-gift-filter/c1: do not raise an actor-value violation whose minimised path has a step by another actor that passes `attacker` as an argument (a filter over APEX's output; APEX itself unchanged)",
      experiment: "E-C1", baseline: "apex-shadow/1 unchanged", examples: { vulnerable: ex((u) => u.version === "vulnerable" && u.raised.some((r) => r.engine === "apex")), fixed: ex((u) => u.version === "fixed" && u.raised.some((r) => r.engine === "apex")) },
      expected_outcome: "fewer fixed versions raised, the same pairs separated, no Foundry-supported APEX anchor lost",
      criteria: registered("E-C1", { registered_in: null, success: "", failure: "", insufficient: null }) }));
  }
  // Slither detectors that fire on a class's versions but map to no class, and Slither's misses
  const unmapped = ws((w) => w.kind === "W-UNMAPPED"); const missS = ws((w) => w.kind === "W-MISS" && w.engine === "slither");
  if (unmapped.length) {
    [...unmapped, ...missS].forEach((w) => used.add(w.id));
    out.push(graded({ id: "H-SLITHER-MAP", weakness: `Slither misses Library classes it has detectors for: ${missS.map((w) => w.summary).join("; ") || "none above the miss rule"}; ${unmapped.length} unmapped detector(s) fire specifically on one class`, weakness_ids: [...unmapped, ...missS].map((w) => w.id),
      evidence: { summary: unmapped.slice(0, 6).map((w) => w.summary).join("; "), cells: [...new Set([...unmapped, ...missS].flatMap((w) => w.evidence))].slice(0, 200) }, engines_affected: ["slither"],
      suspected_reason: "the detector-to-class map (capabilities.ts) lists only detectors judged to be bug classes; some unmapped detectors (for example `timestamp`, `low-level-calls`) may still indicate a Library class in this corpus. They may equally be style signals that correlate with the corpus, not with the bug.",
      proposed_improvement: "slither-class-map/c1: extra mappings derived mechanically on the development half only (preregistered rule), never used by the engine",
      experiment: "E-C2", baseline: "SLITHER_DETECTOR_CLASS unchanged", examples: { vulnerable: unmapped.slice(0, 5).map((w) => w.evidence[0] ?? "").filter(Boolean), fixed: [] },
      expected_outcome: "if the signal is real: at least 3 added true positives on eval at 50% precision or better, none on fixed versions; if it is corpus correlation: precision below 50%",
      criteria: registered("E-C2", { registered_in: null, success: "", failure: "", insufficient: null }) }));
  }
  // Foundry's frozen templates cannot reach anchors that take parameters
  const reach = ws((w) => w.kind === "W-FOUNDRY-REACH");
  if (reach.length) {
    reach.forEach((w) => used.add(w.id));
    const n = reach[0]!.numbers[`reason: ${CANDIDATE_TAKES_PARAMS}`] ?? 0;
    out.push(graded({ id: "H-FOUNDRY-ARGS", weakness: reach[0]!.summary, weakness_ids: reach.map((w) => w.id), evidence: { summary: `${n} access-control anchor(s) abstained with "${CANDIDATE_TAKES_PARAMS}"`, cells: reach[0]!.evidence.slice(0, 200) }, engines_affected: ["foundry"],
      suspected_reason: "T-AC-ROLE@1 calls only anchors without inputs; most access-control anchors in the corpus take an address or an amount",
      proposed_improvement: "T-AC-ROLE@2-candidate (existing, measurement only): the same frozen harness with the anchor's arguments filled by a fixed policy",
      experiment: "E-C3", baseline: "frozen T-AC-ROLE@1", examples: { vulnerable: reach[0]!.evidence.slice(0, 5), fixed: [] },
      expected_outcome: "at least 3 eval anchors measured, no would-be support on a fixed twin, no change where T-AC-ROLE@1 already applies",
      criteria: registered("E-C3", { registered_in: null, success: "", failure: "", insufficient: null }) }));
  }
  // every other weakness: a hypothesis with no experiment built (proposed only, criteria not registered)
  for (const w of weaknesses.filter((x) => !used.has(x.id))) {
    out.push(graded({ id: `H-${w.id.replace(/[^A-Za-z0-9]+/g, "-")}`, weakness: w.summary, weakness_ids: [w.id], evidence: { summary: w.summary, cells: w.evidence.slice(0, 200) }, engines_affected: [w.engine],
      suspected_reason: SUSPECTED[w.kind], proposed_improvement: "none built yet", experiment: null, baseline: `${w.engine} as registered in the cycle`,
      examples: { vulnerable: w.evidence.filter((e) => e.includes("/vulnerable/")).slice(0, 5), fixed: w.evidence.filter((e) => e.includes("/fixed/")).slice(0, 5) },
      expected_outcome: "not stated: no experiment exists", criteria: { registered_in: null, success: "not registered: no experiment exists, so nothing is graded", failure: "not registered", insufficient: null } }));
  }
  return out;
}
const SUSPECTED: Record<Weakness["kind"], string> = {
  "W-FIXED-FIRES": "not investigated: the engine's rule may not see the check the fix added",
  "W-NO-SEPARATION": "not investigated: the engine may be raising something the fix does not touch",
  "W-MISS": "not investigated: the engine may lack a rule for the patterns this class takes in the corpus",
  "W-ABSTAIN": "not investigated: the engine stops at a language feature it does not model",
  "W-FOUNDRY-REACH": "not investigated",
  "W-UNMAPPED": "not investigated",
};
