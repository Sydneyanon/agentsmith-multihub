import { describe, expect, it } from "vitest";
import { TEMPLATES } from "../../engine/reproduction/registry.js";
import { decideTier, EVIDENCE_TEMPLATES, FINDING_TIER_RULE, reproductionCheck, TIER_RULES, type ReproductionRecord, type TierEvaluation } from "./findings.js";

/** Step 4, workstream B: the finding-tier rules, exactly as stated (TIER_RULES), on hand-built records. */
const ev = (o: Partial<TierEvaluation> & Pick<TierEvaluation, "outcome">): TierEvaluation => ({ evaluation_id: `e-${Math.random().toString(16).slice(2)}`, hypothesis_id: "h1", evaluator_id: "x", evaluator: "x@1", analysis_family: "f", relation: "cross-family", relation_to_investigation: "cross-family", ...o });
const repro = (o: Partial<Omit<ReproductionRecord, "check">> = {}): Omit<ReproductionRecord, "check"> => ({
  hypothesis_id: "h1", evaluation_id: "r1", step_id: "s", template: "T-UC-SEND@1", oracle: "O-SILENT@1", controls: ["C-NOOP", "C-HONEST"], outcome: "supports", code: "oracle_fired", effect_tier: "loss", observations: {}, abstained: false, reason: null,
  harness: [{ path: "test/Repro.t.sol", blob_sha256: "a".repeat(64), stored: true, rehash_ok: true }], match_test: "test_",
  tool: { name: "forge", version: "1.5.1", verified: true, manifest_sha256: "b".repeat(64), runs: 2, identical_runs: true, raw_output_sha256: ["c".repeat(64), "d".repeat(64)], raw_output_blobs: [], exit_codes: [1, 1] },
  target_compile: null, ...o });
const checked = (r: Omit<ReproductionRecord, "check">, latest: string | null = "supports", rel: TierEvaluation["relation"] = "cross-family"): ReproductionRecord => ({ ...r, check: reproductionCheck(r, latest, rel) });
const parser = (outcome: string, rel: TierEvaluation["relation"] = "same-family") => ev({ outcome, evaluator_id: "execution-challenge-unchecked-call", evaluator: "execution-challenge-unchecked-call@1", analysis_family: "agentsmith-solidity-parser", relation: rel, relation_to_investigation: rel });
const forge = (outcome: string) => ev({ evaluation_id: "r1", outcome, evaluator_id: "foundry-forge", evaluator: "foundry-forge@1.5.1+oracle-x", analysis_family: "evm-execution" });

describe("finding tiers (agentsmith-finding-tier/1)", () => {
  it("HYPOTHESIS: nothing evaluated it, or only recorded abstentions", () => {
    expect(decideTier([], [], "relation_to_investigation")).toMatchObject({ tier: "hypothesis", clause: "H", rule: FINDING_TIER_RULE });
    expect(decideTier([ev({ outcome: "inconclusive", evaluator_id: "no-independent-validator", relation: "abstention", relation_to_investigation: "abstention" })], [], "relation_to_investigation").tier).toBe("hypothesis");
  });
  it("INCONCLUSIVE: evaluated, but only inconclusive or same/unknown-family supports (corroboration only)", () => {
    expect(decideTier([parser("inconclusive")], [], "relation_to_investigation").tier).toBe("inconclusive");
    const same = decideTier([parser("supports")], [], "relation_to_investigation");
    expect(same).toMatchObject({ tier: "inconclusive", clause: "I" }); expect(same.corroboration_only).toHaveLength(1);
    expect(decideTier([ev({ outcome: "supports", relation: "unknown-family", relation_to_investigation: "unknown-family" })], [], "relation_to_investigation").tier).toBe("inconclusive");
  });
  it("SUPPORTED: a cross-family support of the WHOLE investigation; the per-hypothesis relation is not enough for the investigation tier", () => {
    expect(decideTier([parser("supports", "cross-family")], [], "relation_to_investigation").tier).toBe("supported");
    // cross-family to its own generator (a Slither lead) but same-family to the investigation (a structural lead shares it): not supported
    const e = ev({ outcome: "supports", analysis_family: "agentsmith-solidity-parser", relation: "cross-family", relation_to_investigation: "same-family" });
    expect(decideTier([e], [], "relation_to_investigation").tier).toBe("inconclusive");
    expect(decideTier([e], [], "relation").tier).toBe("supported");
  });
  it("WEAKENED takes precedence over support and over a passing reproduction, and records the disagreement", () => {
    const d = decideTier([parser("supports", "cross-family"), ev({ outcome: "weakens" })], [checked(repro())], "relation_to_investigation");
    expect(d).toMatchObject({ tier: "weakened", clause: "W", disagreement: true });
    expect(decideTier([ev({ outcome: "contradicts" })], [], "relation_to_investigation").tier).toBe("weakened");
    // owner decision A (2026-11-29): the legacy raw verdict is preserved and visible, only the canonical tier is weakened
    const raw = ev({ outcome: "contradicts" }); const legacy = decideTier([raw], [], "relation_to_investigation");
    expect(legacy).toMatchObject({ tier: "weakened", clause: "W", basis_evaluation_ids: [raw.evaluation_id] });
    expect(legacy.reason).toContain("contradicts");
    expect(raw.outcome).toBe("contradicts"); // the input evaluation is not rewritten
    expect(decideTier([forge("weakens")], [checked(repro({ outcome: "weakens", code: "consequence_not_demonstrated" }), "weakens")], "relation_to_investigation")).toMatchObject({ tier: "weakened", disagreement: false });
  });
  it("REPRODUCED only by a passing template-reproduction record (every R condition), never by a support alone", () => {
    expect(decideTier([forge("supports")], [checked(repro())], "relation_to_investigation")).toMatchObject({ tier: "reproduced", clause: "R", basis_evaluation_ids: ["r1"] });
    expect(decideTier([forge("supports")], [], "relation_to_investigation").tier).toBe("supported"); // a foundry support with no re-checkable record
  });
  it("each R condition, failing alone, denies 'reproduced'", () => {
    const fails: Array<[string, ReproductionRecord]> = [
      ["(1)", checked(repro(), "inconclusive")],
      ["(2)", checked(repro({ code: "tool_unverified" }))],
      ["(3)", checked(repro({ template: "T-OVF-WRAP@1" }))],
      ["(4)", checked(repro({ tool: { ...repro().tool!, verified: false } }))],
      ["(4)", checked(repro({ tool: { ...repro().tool!, identical_runs: false } }))],
      ["(4)", checked(repro({ tool: { ...repro().tool!, runs: 1, raw_output_sha256: ["c".repeat(64)] } }))],
      ["(5)", checked(repro({ harness: [{ path: "test/Repro.t.sol", blob_sha256: "a".repeat(64), stored: true, rehash_ok: false }] }))],
      ["(5)", checked(repro({ harness: [] }))],
      ["(6)", checked(repro(), "supports", "same-family")],
    ];
    for (const [clause, r] of fails) {
      expect(r.check.passes, clause).toBe(false);
      expect(r.check.failed.join(" "), clause).toContain(clause);
      expect(decideTier([forge("supports")], [r], "relation_to_investigation").tier, clause).not.toBe("reproduced");
    }
    expect(checked(repro()).check).toEqual({ passes: true, failed: [] });
  });
  it("the rules are stated for every tier, and the evidence templates mirror the frozen registry (useAs evidence)", () => {
    expect(Object.keys(TIER_RULES).sort()).toEqual(["hypothesis", "inconclusive", "reproduced", "supported", "weakened"]);
    expect(Object.fromEntries(Object.values(TEMPLATES).filter((t) => t.useAs === "evidence").map((t) => [t.id, t.classes]))).toEqual(EVIDENCE_TEMPLATES);
    expect(JSON.stringify(TIER_RULES)).not.toMatch(/confirmed/);
  });
});
