import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BASELINE_DIR, buildDevBaseline, renderDevBaselineModule } from "./dev-baseline-main.js";
import { scoreDevBaseline, type InvestigationIn, type KeyItem } from "./dev-baseline.js";

const key: KeyItem[] = [
  { id: "K1", file: "a.sol", contract: "A", function: "f", class: "reentrancy", accepted_classes: ["reentrancy"] },
  { id: "K2", file: "a.sol", contract: "A", function: "g", class: "access-control", accepted_classes: ["access-control", "initializer"] },
  { id: "K3", file: "b.sol", contract: "B", function: "h", class: "unchecked-call", accepted_classes: ["unchecked-call"] },
];
const S = "solidity-structural-specialists@1", L = "slither@0.11.3";
const inv = (id: string, file: string, contract: string, fn: string, cls: string, hs: Array<[string, string]>): InvestigationIn => ({ investigation_id: id, anchor: { file, contract, function: fn, class: cls }, hypotheses: hs.map(([hypothesis_id, generator]) => ({ hypothesis_id, generator })) });
const investigations = [
  inv("i1", "a.sol", "A", "f", "reentrancy", [["h1", S], ["h2", L]]),          // K1: both, strict
  inv("i2", "a.sol", "A", "g", "initializer", [["h3", S]]),                    // K2: structural only, strict by an accepted class
  inv("i3", "b.sol", "B", "h", "slither-missing-zero-check", [["h4", L]]),     // K3: slither at the location, wrong class
  inv("i4", "b.sol", "B", "other", "unchecked-call", [["h5", L], ["h6", L]]),  // near K3, never counted
  inv("i5", "c.sol", "C", "x", "access-control", [["h7", S]]),                 // on no key item
];
const hyp = (id: string, evals: Array<[string, string, string]>) => ({ id, evaluations: evals.map(([evaluator_id, outcome, created_at]) => ({ evaluator_id, outcome, created_at })) });
const hypotheses = [
  hyp("h1", [["reentrancy-execution-validator", "inconclusive", "2026-01-01T00:00:00Z"], ["reentrancy-execution-validator", "supports", "2026-01-02T00:00:00Z"], ["foundry-forge", "supports", "2026-01-03T00:00:00Z"]]),
  hyp("h2", [["reentrancy-execution-validator", "weakens", "2026-01-01T00:00:00Z"]]),
  hyp("h3", [["execution-challenge-initializer", "inconclusive", "2026-01-01T00:00:00Z"]]),
  hyp("h4", [["no-independent-validator", "inconclusive", "2026-01-01T00:00:00Z"]]),
  hyp("h5", []), hyp("h6", []), hyp("h7", []),
];
const templates = [{ hypothesis_id: "h1", outcome: "supports", abstained: false }, { hypothesis_id: "h3", outcome: "inconclusive", abstained: true, code: "unsupported_by_model" }, { hypothesis_id: "h7", outcome: "inconclusive", abstained: true, code: "input_invalid" }];

describe("per-engine development baseline scorer", () => {
  const r = scoreDevBaseline(key, investigations, hypotheses, templates);
  it("scores each producer alone: a strict match needs the function AND an accepted class; a neighbouring function is only near", () => {
    expect(r.producers.structural).toMatchObject({ version: "1", leads: 3, investigations: 3, matched_strict: ["K1", "K2"], matched_location: ["K1", "K2"], missed: ["K3"], only_this_producer: ["K2"], leads_on_no_key_item: 1, precision: "NOT MEASURED" });
    expect(r.producers.slither).toMatchObject({ version: "0.11.3", leads: 4, matched_strict: ["K1"], matched_location: ["K1", "K3"], missed: ["K2"], only_this_producer: [], leads_on_no_key_item: 2 });
    expect(r.producers.slither!.key.find((k) => k.id === "K3")).toEqual({ id: "K3", location: true, strict: false, lead_classes: ["slither-missing-zero-check"], near: ["other"] });
  });
  it("reports the union beside the stronger single producer without calling it better", () => {
    expect(r.union).toMatchObject({ matched_strict: ["K1", "K2"], matched_location: ["K1", "K2", "K3"], by_both: ["K1"], by_neither: ["K3"], stronger_single: { producer: "structural", matched_strict: 2 } });
    expect(r.union.note).toContain("no claim");
  });
  it("scores executors on the leads they were given, takes the latest evaluation, and names every abstention cause", () => {
    expect(r.executors.challenge).toMatchObject({ attempts: 4, supports: 1, weakens: 1, abstained: 2, key_items_supported: ["K1"], key_items_weakened: ["K1"] });
    expect(r.executors.challenge.abstained_by_cause).toEqual([{ cause: "no validator for this class", count: 1 }, { cause: "validator abstained", count: 1 }]);
    expect(r.executors.foundry).toMatchObject({ attempts: 3, supports: 1, weakens: 0, abstained: 2, key_items_supported: ["K1"], key_items_attempted: ["K1", "K2"] });
    expect(r.executors.foundry.abstained_by_cause).toEqual([{ cause: "input_invalid", count: 1 }, { cause: "unsupported_by_model", count: 1 }]);
  });
  it("never computes a precision and refuses inconsistent input", () => {
    expect(JSON.stringify(r)).not.toMatch(/"precision":\s*[0-9]/); expect(r.not_measured[0]).toContain("precision");
    expect(() => scoreDevBaseline(key, investigations, hypotheses, [{ hypothesis_id: "nope", outcome: "supports" }])).toThrow(/unknown hypothesis/);
    expect(() => scoreDevBaseline([...key, key[0]!], investigations, hypotheses, [])).toThrow(/duplicate key item/);
    expect(() => scoreDevBaseline(key, [...investigations, inv("i9", "z.sol", "Z", "z", "x", [["h1", S]])], hypotheses, [])).toThrow(/two investigations/);
  });
  it("a tie between producers names no stronger one", () => {
    const t = scoreDevBaseline(key.slice(0, 1), investigations.slice(0, 1), hypotheses.slice(0, 2), []);
    expect(t.union.stronger_single).toEqual({ producer: null, matched_strict: 1 });
  });
});

describe("the committed baseline result", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
  it("is exactly what re-scoring the stored records gives, and names the files it was scored from", () => {
    const stored = readFileSync(join(root, BASELINE_DIR, "result.json"), "utf8");
    expect(`${JSON.stringify(buildDevBaseline(root), null, 1)}\n`).toBe(stored);
    const r = JSON.parse(stored); expect(r.key_items).toBe(8); expect(r.inputs).toHaveLength(4); expect(r.label).toContain("DEVELOPMENT EVIDENCE");
    expect(readFileSync(join(root, "apps/api/src/engine-evaluation/dev-baseline.generated.ts"), "utf8")).toBe(renderDevBaselineModule(stored, readFileSync(join(root, BASELINE_DIR, "key.json"), "utf8")));
    expect(r.producers.structural.precision).toBe("NOT MEASURED"); expect(r.producers.slither.precision).toBe("NOT MEASURED");
  });
});
