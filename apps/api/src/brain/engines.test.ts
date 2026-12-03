import { describe, expect, it } from "vitest";
import { classOfFamily, ENGINES, engineProfiles, leadChecks, routeEngines } from "./engines.js";

const NO_TOOLS = {}; // no tools image, no binaries: the production API's situation
const TOOLS = { AGENTSMITH_SLITHER_BIN: "/x/slither", AGENTSMITH_SOLC_BIN: "/x/solc", AGENTSMITH_FORGE_BIN: "/x/forge" };

describe("engine profiles", () => {
  it("has one profile per engine, keeps declared, measured, development and production apart, and assumes no stored history without a database", async () => {
    const ps = await engineProfiles(null, NO_TOOLS);
    expect(ps.map((p) => p.id)).toEqual(ENGINES.map((e) => e.id));
    for (const p of ps) expect(p.production).toBeNull();
    const s = ps.find((p) => p.id === "structural")!;
    expect(s.declared.classes).toContain("access-control"); expect(s.available_here.available).toBe(true);
    expect(s.measured.length).toBeGreaterThan(0); expect(s.measured.every((m) => Number.isInteger(m.numerator) && m.denominator > 0 && m.exposure.length > 0)).toBe(true);
    expect(s.development).toMatchObject({ rules: "engine-dev-baseline/1", precision: "NOT MEASURED" }); expect(String(s.development!.label)).toContain("DEVELOPMENT EVIDENCE");
    expect(ps.find((p) => p.id === "slither")!.available_here).toMatchObject({ available: false }); expect(ps.find((p) => p.id === "foundry")!.available_here.reason).toContain("not installed here");
  });
  it("shows no reliability for any engine and class without adjudicated outcomes, and says what is missing", async () => {
    const cells = (await engineProfiles(null, NO_TOOLS)).flatMap((p) => p.by_class);
    expect(cells.length).toBeGreaterThan(10);
    for (const c of cells) { expect(c.reliability).toBe("NOT MEASURED"); expect(c.reliability_missing).toEqual(["no adjudicated outcome in this class"]); expect(c.adjudicated.n).toBe(0); }
  });
  it("makes the development baseline conditional on class: the structural analyzer flagged the access-control bugs Slither did not", async () => {
    const ps = await engineProfiles(null, NO_TOOLS); const cell = (id: string, cls: string) => ps.find((p) => p.id === id)!.by_class.find((c) => c.class === cls)!;
    expect(cell("structural", "access-control").development).toMatchObject({ documented_bugs: 3, flagged: 3, missed: [], exposure: "tuned" });
    expect(cell("slither", "access-control").development).toMatchObject({ documented_bugs: 3, flagged: 0, missed: ["K5", "K7", "K8"], exposure: "seen" });
    expect(cell("structural", "reentrancy").development).toMatchObject({ documented_bugs: 3, flagged: 2, missed: ["K3"] });
    expect(cell("foundry", "access-control").development).toMatchObject({ attempts: 17, supports: 0, abstained: 16 });
  });
  it("names weaknesses with their basis, including shared blind spots and abstention", async () => {
    const ps = await engineProfiles(null, NO_TOOLS); const w = (id: string) => ps.find((p) => p.id === id)!.weaknesses;
    expect(w("structural").some((x) => x.basis === "development" && x.weakness.includes("K3 (reentrancy)"))).toBe(true);
    expect(w("slither").some((x) => x.weakness.includes("flagged no documented bug that another producer did not also flag"))).toBe(true);
    expect(w("foundry").some((x) => x.weakness.includes("abstained on 33 of 36 attempts"))).toBe(true);
    expect(w("structural").some((x) => x.basis === "declared")).toBe(true);
    expect(ps.find((p) => p.id === "challenge")!.shares_family_with).toContain("structural"); expect(ps.find((p) => p.id === "slither")!.shares_family_with).toEqual([]);
  });
  it("maps stored lead families to classes and nothing else", () => {
    expect(classOfFamily("solidity-access-control")).toBe("access-control"); expect(classOfFamily("slither-reentrancy-eth")).toBe("reentrancy");
    expect(classOfFamily("slither-naming-convention")).toBeNull(); expect(classOfFamily("something-else")).toBeNull();
  });
});

describe("brain-engine-router/1", () => {
  const stages = ["analyze_structure", "challenge_leads"];
  it("on the production machine selects the structural engine then challenge, and skips every other engine with a rule and a reason", async () => {
    const r = routeEngines({ solidityProductionSource: true, approvedStages: stages, unattended: true }, await engineProfiles(null, NO_TOOLS));
    expect(r.filter((x) => x.selected).map((x) => [x.engine, x.order])).toEqual([["structural", 1], ["challenge", 2]]);
    const why = Object.fromEntries(r.filter((x) => !x.selected).map((x) => [x.engine, x.rule]));
    expect(why).toEqual({ slither: "R3", foundry: "R3", apex: "R3", weirdness: "R2", claude: "R2" });
    expect(r.every((x) => x.reason.length > 10)).toBe(true);
    expect(r.find((x) => x.engine === "challenge")!.reason).toContain("corroboration, not independent confirmation");
  });
  it("cannot select a stage the approval does not cover, even when the tool is installed", async () => {
    const r = routeEngines({ solidityProductionSource: true, approvedStages: stages, unattended: true }, await engineProfiles(null, TOOLS));
    expect(r.find((x) => x.engine === "slither")).toMatchObject({ selected: false, rule: "R4" });
    expect(r.find((x) => x.engine === "foundry")).toMatchObject({ selected: false, rule: "R4" });
  });
  it("adds Slither as a second producer only for its different analysis family, and never allocates reproduction up front", async () => {
    const r = routeEngines({ solidityProductionSource: true, approvedStages: [...stages, "slither_scan", "foundry_validate"], unattended: true }, await engineProfiles(null, TOOLS));
    expect(r.filter((x) => x.selected).map((x) => x.engine)).toEqual(["structural", "slither", "challenge"]);
    expect(r.find((x) => x.engine === "slither")!.reason).toMatch(/different analysis family \(slither-ir\).*0 documented bug\(s\) only it flagged/);
    expect(r.find((x) => x.engine === "challenge")!.reason).toContain("cross-family for slither leads");
    expect(r.find((x) => x.engine === "foundry")).toMatchObject({ selected: false, rule: "R5" });
  });
  it("runs nothing on a commit with no Solidity production source", async () => {
    const r = routeEngines({ solidityProductionSource: false, approvedStages: stages, unattended: true }, await engineProfiles(null, TOOLS));
    expect(r.every((x) => !x.selected && x.rule === "R1")).toBe(true); expect(r).toHaveLength(ENGINES.length);
  });
});

describe("independent checks for one lead", () => {
  it("calls the validators same-family for a structural lead and cross-family for a Slither lead; Foundry is cross-family for both", async () => {
    const ps = await engineProfiles(null, NO_TOOLS);
    const structural = leadChecks({ generatorKind: "deterministic_rule", generatorId: "solidity-structural-specialists", family: "solidity-access-control" }, ps);
    expect(structural.find((c) => c.engine === "challenge")).toMatchObject({ covers_class: true, relation: "same-family", available_here: true });
    expect(structural.find((c) => c.engine === "foundry")).toMatchObject({ covers_class: true, relation: "cross-family", available_here: false });
    const slither = leadChecks({ generatorKind: "deterministic_rule", generatorId: "slither", family: "slither-reentrancy-eth" }, ps);
    expect(slither.find((c) => c.engine === "challenge")).toMatchObject({ covers_class: true, relation: "cross-family" });
    const uncovered = leadChecks({ generatorKind: "deterministic_rule", generatorId: "slither", family: "slither-locked-ether" }, ps);
    expect(uncovered.find((c) => c.engine === "challenge")).toMatchObject({ covers_class: false }); expect(uncovered.find((c) => c.engine === "challenge")!.note).toContain("does not cover");
    const unknown = leadChecks({ generatorKind: "model", generatorId: "some-new-model", family: "solidity-reentrancy" }, ps);
    expect(unknown.find((c) => c.engine === "foundry")).toMatchObject({ relation: "unknown-family" }); expect(unknown.find((c) => c.engine === "foundry")!.note).toContain("never counted as independent");
  });
});
