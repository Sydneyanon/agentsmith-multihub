import { describe, expect, it } from "vitest";
import { compareWithEngines } from "./experiment.js";
import type { BrainHypothesis } from "./hypothesize.js";

const h = (fn: string, by: string) => ({ id: `${fn}<-${by}`, target: { contract: "C", function: fn, unlocked_by: by, variable: "C.v" } }) as BrainHypothesis;
describe("Brain questions against engine leads", () => {
  it("counts overlap by function, keeps untested apart from tested, and measures no false positive or miss without answers", () => {
    const c = compareWithEngines([h("C.sweep(address)", "C.register()"), h("C.pay()", "C.join()")], ["C.sweep", "C.other"], [{ hypothesis: "C.sweep(address)<-C.register()", outcome: "supported" }]);
    expect(c).toMatchObject({ brain_questions: 2, functions_with_engine_leads: 2, overlap: 1, brain_only: 1, engine_only: 1, tested: 1, supported: 1, not_supported: 0, untested: 1, adjudicated: 0, false_positives: "NOT MEASURED", misses: "NOT MEASURED" });
    expect(compareWithEngines([h("C.a()", "C.b()")], [], [{ hypothesis: "x", outcome: "abstained" }])).toMatchObject({ tested: 0, abstained_or_failed: 1, untested: 0, brain_only: 1 });
    expect(compareWithEngines([], ["C.x"])).toMatchObject({ brain_questions: 0, engine_only: 1 });
  });
});
