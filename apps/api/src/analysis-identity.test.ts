import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANALYSIS_IDENTITIES, ANALYSIS_IDENTITIES_0016, analysisIdentity, CONDITION_VALIDATOR_IDENTITIES, evaluationRelation, PARSER_FAMILY } from "./analysis-identity.js";
import { CONDITION_VALIDATOR_METHOD, CONDITION_VALIDATORS } from "./analysis/solidity/validators/index.js";
import { CAPABILITIES } from "./engine/capabilities.js";
import { SPECIALIST_ID, VALIDATOR_ID } from "./analysis/solidity/pipeline.js";

const seed = readFileSync(join(__dirname, "..", "..", "..", "db", "migrations", "0016_research_independence.sql"), "utf8");

describe("analysis identities (generator and evaluator families)", () => {
  it("migration 0016's seed (R3a) equals the code registry row for row", () => {
    const block = seed.slice(seed.indexOf("INSERT INTO analysis_identities"), seed.indexOf(";", seed.indexOf("INSERT INTO analysis_identities")));
    const rows = [...block.matchAll(/\('([^']+)', '([^']+)', '([^']+)', '([^']+)'\)/g)].map((m) => ({ id: m[1], role: m[2], analysisFamily: m[3], method: m[4] }));
    expect(rows).toEqual(ANALYSIS_IDENTITIES_0016.map((x) => ({ ...x })));
  });

  it("the condition-validator identity draft equals the code registry row for row, and every condition validator is registered in the parser family", () => {
    const draft = readFileSync(join(__dirname, "..", "..", "..", "db", "drafts", "v1-condition-validators", "v1_condition_validators.sql"), "utf8");
    const block = draft.slice(draft.indexOf("INSERT INTO analysis_identities"), draft.indexOf(";", draft.indexOf("INSERT INTO analysis_identities")));
    const rows = [...block.matchAll(/\('([^']+)', '([^']+)', '([^']+)', '([^']+)'\)/g)].map((m) => ({ id: m[1], role: m[2], analysisFamily: m[3], method: m[4] }));
    expect(rows).toEqual(CONDITION_VALIDATOR_IDENTITIES.map((x) => ({ ...x })));
    expect(ANALYSIS_IDENTITIES).toEqual([...ANALYSIS_IDENTITIES_0016, ...CONDITION_VALIDATOR_IDENTITIES]);
    expect(CONDITION_VALIDATORS.map((v) => v.id).sort()).toEqual(CONDITION_VALIDATOR_IDENTITIES.map((x) => x.id).sort());
    for (const v of CONDITION_VALIDATORS) expect(analysisIdentity(v.id)).toEqual({ id: v.id, role: "evaluator", analysisFamily: PARSER_FAMILY, method: CONDITION_VALIDATOR_METHOD });
    // cross-family to Slither, same-family (corroboration only) to the structural specialists
    expect(evaluationRelation({ kind: "deterministic_rule", id: "slither" }, "condition-validator-strict-equality")).toBe("cross-family");
    expect(evaluationRelation({ kind: "deterministic_rule", id: "solidity-structural-specialists" }, "condition-validator-reentrancy-gas-stipend")).toBe("same-family");
  });

  it("the specialists and the execution validators share the parser substrate but not the method", () => {
    const g = analysisIdentity(SPECIALIST_ID)!; const v = analysisIdentity(VALIDATOR_ID)!;
    expect(g.analysisFamily).toBe(PARSER_FAMILY); expect(v.analysisFamily).toBe(PARSER_FAMILY); expect(g.method).not.toBe(v.method);
    expect(analysisIdentity("slither")!.analysisFamily).toBe("slither-ir");
    expect(analysisIdentity("foundry-forge")!.analysisFamily).toBe("evm-execution");
  });

  it("classifies agreement: same family is corroboration, a different family is independent, anything unlisted never counts", () => {
    const spec = { kind: "deterministic_rule", id: SPECIALIST_ID };
    expect(evaluationRelation(spec, VALIDATOR_ID)).toBe("same-family");
    expect(evaluationRelation(spec, "execution-challenge-access-control")).toBe("same-family");
    expect(evaluationRelation(spec, "foundry-forge")).toBe("cross-family");
    expect(evaluationRelation({ kind: "deterministic_rule", id: "slither" }, VALIDATOR_ID)).toBe("cross-family");
    expect(evaluationRelation(spec, "no-independent-validator")).toBe("abstention");
    expect(evaluationRelation(spec, "an-unregistered-checker")).toBe("unknown-family");
    expect(evaluationRelation({ kind: "deterministic_rule", id: "rule-x" }, "foundry-forge")).toBe("unknown-family");
    expect(evaluationRelation({ kind: "human", id: "owner" }, VALIDATOR_ID)).toBe("cross-family");
    // a generator id used as an evaluator id is never an independent evaluator
    expect(evaluationRelation({ kind: "deterministic_rule", id: "slither" }, SPECIALIST_ID)).toBe("unknown-family");
  });

  it("every active producer and evaluator capability that writes hypotheses or evaluations has a family", () => {
    for (const c of CAPABILITIES) {
      if (c.status !== "active") continue;
      if (c.kind === "producer") expect(analysisIdentity(c.id)?.role, c.id).toBe("generator");
      if (c.kind === "evaluator" && c.id !== "agentsmith-execution-validators") expect(analysisIdentity(c.id)?.role, c.id).toBe("evaluator");
    }
    // the declared execution-validator capability writes under per-class evaluator ids, all in the parser family
    for (const cls of CAPABILITIES.find((c) => c.id === "agentsmith-execution-validators")!.classes)
      expect(analysisIdentity(cls === "reentrancy" ? VALIDATOR_ID : `execution-challenge-${cls}`)?.analysisFamily, cls).toBe(PARSER_FAMILY);
  });
});
