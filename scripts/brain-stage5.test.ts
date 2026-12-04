import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { libraryAudit, parseSwcYaml, SWC_CLASS, type EvalVersion } from "./brain-cycle/stage5/datasets.js";
import { apexCategories, gradeD5, gradeF5, gradeM2, gradeV5, isPositive, labelledClean, m2Queries, mulberry32, pairedBootstrap, review5, setOf, type BaselineRun, type VersionRuns } from "./brain-cycle/stage5/evaluate5.js";
import { prereg4Check } from "./brain-cycle/stage4/experiments4.js";
import type { Case } from "./brain-cycle/stage4/memory.js";

const v = (o: Partial<EvalVersion> & Pick<EvalVersion, "id">): EvalVersion => ({ dataset: "swc-registry", pair: null, version: "vulnerable", path: `${o.id}.sol`, sha256: createHash("sha256").update(o.id).digest("hex"), store: "", labels: [], label_source: "", class: null, classes: [], confidence: "benchmark-labelled", real_world: false, dup_of: null, dup_rule: null, provenance: { repository: "", url: "", commit: "", licence: "", path: "" }, ...o });
const base = (supports: boolean): BaselineRun => ({ structural: { ok: true, classes: [] }, slither: { ok: true, code: null, classes: [] }, apex: { state: "ran", code: null, summary: null },
  foundry: { schema: "agentsmith-brain-cycle-foundry/1", unrunnable: [], leads: supports ? [{ anchor: { contract: "C", function: "f", cls: "access-control" }, sources: ["slither"], leads: [], origin: "own", verdict: "supports", code: "oracle_fired", template: "T-AC-ROLE@1", apex_profit: null, run: {} as never }] : [] } });
const run = (x: EvalVersion, outcome: string, all: EvalVersion[], baseline = false): VersionRuns => ({ v: x, set: setOf(x, all), baseline: base(baseline), candidates: { "T-REENT@1c": { outcome: outcome as never, code: outcome === "supports" ? "oracle_fired" : "x" } } });
const reent = (id: string, ds: EvalVersion["dataset"] = "swc-registry", pair: string | null = null) => v({ id, dataset: ds, pair, path: ds === "swc-registry" ? `${id}.sol` : `reentrancy/${id}.sol`, labels: ds === "swc-registry" ? [{ swc: "SWC-107", count: 1, lines: [3] }] : [], classes: ["reentrancy"], class: "reentrancy" });

describe("Stage 5 datasets", () => {
  it("parses the SWC registry's YAML labels, including count 0 for a fixed version", () => {
    const y = "description: x\nissues:\n- id: SWC-107\n  count: 1\n  locations:\n  - bytecode_offsets:\n      '0x1': [12]\n    line_numbers:\n      simple_dao.sol: [19, 22]\n- id: SWC-101\n  count: 0\n  locations: []\n";
    expect(parseSwcYaml(y)).toEqual([{ swc: "SWC-107", count: 1, lines: [19, 22] }, { swc: "SWC-101", count: 0, lines: [] }]);
  });
  it("maps SWC ids to Library classes with a fixed table", () => { expect(SWC_CLASS["SWC-107"]).toBe("reentrancy"); expect(SWC_CLASS["SWC-115"]).toBe("access-control"); expect(SWC_CLASS["SWC-110"]).toBeUndefined(); });
  it("audits Library entries: synthetic twins apart from real pairs; T3 labels are not independent evidence", () => {
    const part = (status: string, where: string | null, tier: string | null = null) => ({ status, where, tier });
    const rows = libraryAudit([
      { id: "syn-a", source: "synthetic", class: "reentrancy", partition: "synthetic", labels: [{ label: "vulnerable", tier: "S" }], provenance: {}, parts: { vulnerable_code: part("present", "a.sol"), fixed_code: part("present", "b.sol"), reproduction: part("absent", null) } },
      { id: "sb-a", source: "smartbugs-curated", class: "reentrancy", partition: "library", labels: [{ label: "vulnerable", tier: "T3" }], provenance: { url: "u", commit: "c", path: "p" }, parts: { vulnerable_code: part("present", "a.sol"), fixed_code: part("absent", null), reproduction: part("absent", null) } },
      { id: "dfhl-a", source: "defihacklabs", class: "access-control", partition: "library", labels: [{ label: "vulnerable", tier: "T1" }], provenance: { url: "u", commit: "c", path: "p" }, parts: { vulnerable_code: part("reference", null), fixed_code: part("absent", null), reproduction: part("present", "t.sol", "T1") } },
    ]);
    expect(rows[0]).toMatchObject({ confidence: "synthetic", synthetic_twin: true, real_vulnerable_code: false, label: "authored-here (S)" });
    expect(rows[1]).toMatchObject({ confidence: "low", real_vulnerable_code: true, real_fixed_code: false, label: "extracted-unchecked (T3)", provenance: "commit-pinned" });
    expect(rows[2]).toMatchObject({ real_vulnerable_code: false, reproducible_outcome: true, label: "independent-executed (T1)" });
  });
});

describe("Stage 5 sets and labels", () => {
  it("never grades a Library duplicate, the fixed side of a duplicated pair, or a honeypot", () => {
    const a = v({ id: "swc-x", pair: "swc-x", dup_of: "sb-x/vulnerable" }); const af = v({ id: "swc-x-fixed", pair: "swc-x", version: "fixed" });
    const h = v({ id: "nssc-honeypots-a", dataset: "not-so-smart-contracts", confidence: "honeypot" }); const i = reent("swc-y");
    const all = [a, af, h, i];
    expect([a, af, h, i].map((x) => setOf(x, all))).toEqual(["exposed", "exposed", "honeypot", "independent"]);
    // a dataset this project developed on before Stage 5 is never independent
    expect(setOf(reent("nssc-r", "not-so-smart-contracts"), all)).toBe("exposed");
  });
  it("positives come from the dataset's own label only", () => {
    expect(isPositive("T-REENT@1c", reent("swc-y"))).toBe(true);
    expect(isPositive("T-REENT@1c", reent("nssc-r", "not-so-smart-contracts"))).toBe(true);
    expect(isPositive("T-TXORIGIN@1c", reent("swc-y"))).toBe(false);
    expect(isPositive("T-REENT@1c", v({ id: "f", version: "fixed", labels: [{ swc: "SWC-107", count: 0, lines: [] }] }))).toBe(false);
    expect(labelledClean(v({ id: "f", version: "fixed", labels: [{ swc: "SWC-107", count: 0, lines: [] }] }))).toBe(true);
  });
});

describe("E-F5 grader (pre-registered rules)", () => {
  const p1 = reent("swc-a", "swc-registry", "swc-a"); const f1 = v({ id: "swc-a-fixed", pair: "swc-a", version: "fixed", labels: [{ swc: "SWC-107", count: 0, lines: [] }] });
  const p2 = reent("swc-b"); const p3 = reent("swc-c"); const other = v({ id: "swc-o", classes: ["other"], class: "other" });
  const all = [p1, f1, p2, p3, other];
  it("fails on any support on a fixed version, whatever else happened", () => {
    const g = gradeF5("T-REENT@1c", [run(p1, "supports", all), run(f1, "supports", all), run(p2, "supports", all), run(p3, "supports", all), run(other, "weakens", all)], "s");
    expect(g.result).toBe("fail"); expect(g.why).toMatch(/fixed/);
  });
  it("passes only with half the positives, more than the baseline, in every dataset, precision >= 0.5", () => {
    expect(gradeF5("T-REENT@1c", [run(p1, "supports", all), run(f1, "weakens", all), run(p2, "supports", all), run(p3, "weakens", all), run(other, "weakens", all)], "s")).toMatchObject({ result: "pass", figures: { pairs_discriminated: 1 } });
    // under half the positives
    expect(gradeF5("T-REENT@1c", [run(p1, "supports", all), run(f1, "weakens", all), run(p2, "weakens", all), run(p3, "weakens", all), run(other, "weakens", all)], "s").result).toBe("fail");
    // the baseline already supports as many
    expect(gradeF5("T-REENT@1c", [run(p1, "supports", all, true), run(f1, "weakens", all), run(p2, "supports", all, true), run(p3, "weakens", all), run(other, "weakens", all)], "s").result).toBe("fail");
    // off-target supports pull precision under 0.5
    const o2 = v({ id: "swc-o2", classes: ["other"], class: "other" }); const o3 = v({ id: "swc-o3", classes: ["other"], class: "other" }); const all2 = [...all, o2, o3];
    expect(gradeF5("T-REENT@1c", [run(p1, "supports", all2), run(f1, "weakens", all2), run(p2, "supports", all2), run(p3, "weakens", all2), run(other, "supports", all2), run(o2, "supports", all2), run(o3, "supports", all2)], "s").result).toBe("fail");
  });
  it("is insufficient under three positives", () => {
    expect(gradeF5("T-REENT@1c", [run(p1, "supports", all), run(f1, "weakens", all)], "s").result).toBe("insufficient");
  });
  it("E-D5 counts a pair separated only when the fixed version is not supported", () => {
    const pairs = [0, 1, 2].flatMap((i) => [reent(`swc-p${i}`, "swc-registry", `swc-p${i}`), v({ id: `swc-p${i}-fixed`, pair: `swc-p${i}`, version: "fixed" })]);
    const rs = pairs.map((x) => run(x, x.version === "vulnerable" ? "supports" : "weakens", pairs));
    expect(gradeD5(rs, "s")).toMatchObject({ result: "pass", figures: { baseline_separated: 0, with_candidates_separated: 3 } });
    rs[1] = run(pairs[1]!, "supports", pairs); expect(gradeD5(rs, "s").result).toBe("fail");
  });
});

describe("E-V5 (validation)", () => {
  const row = (entry: string, cls: string, outcome: string, version: "vulnerable" | "fixed" = "vulnerable", source = "smartbugs-curated") => ({ entry, class: cls, source, version, candidates: { "T-REENT@1c": { outcome, code: "x" } } });
  it("needs 5 positives, recall 0.25, precision 0.5 and no support on a fixed twin", () => {
    const five = [0, 1, 2, 3, 4].map((i) => row(`r${i}`, "reentrancy", i < 2 ? "supports" : "weakens"));
    expect(gradeV5("T-REENT@1c", five, "s").result).toBe("pass");
    expect(gradeV5("T-REENT@1c", [...five, row("syn", "reentrancy", "supports", "fixed", "synthetic")], "s").result).toBe("fail");
    expect(gradeV5("T-REENT@1c", [...five, row("u1", "unchecked-call", "supports"), row("u2", "unchecked-call", "supports"), row("u3", "unchecked-call", "supports")], "s").result).toBe("fail");
    expect(gradeV5("T-REENT@1c", five.slice(0, 4), "s").result).toBe("insufficient");
  });
  it("Sentinel never accepts a validation grade on its own", () => {
    const g = gradeV5("T-REENT@1c", [0, 1, 2, 3, 4].map((i) => row(`r${i}`, "reentrancy", "supports")), "s");
    expect(review5(g, g, true).verdict).toBe("insufficient evidence");
  });
});

describe("E-M2 and the bootstrap", () => {
  it("the PRNG and the interval are deterministic", () => {
    const a = mulberry32(5); const b = mulberry32(5); expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const x = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 ? 1 : 0.33)); const y = Array.from({ length: 30 }, () => 0.33);
    expect(pairedBootstrap(x, y)).toEqual(pairedBootstrap(x, y)); expect(pairedBootstrap(x, y).lo).toBeGreaterThan(0);
    expect(pairedBootstrap(y, y)).toEqual({ mean: 0, lo: 0, hi: 0 });
  });
  it("queries exclude 'other' and classes with fewer than three pool cases; small samples are insufficient", () => {
    const c = (id: string, cls: string, f: string[]): Case => ({ id, entry: id, class: cls, code_sha256: id, behaviour: f, words: [id] });
    const pool = [c("a", "reentrancy", ["x"]), c("b", "reentrancy", ["x"]), c("c", "reentrancy", ["x"]), c("d", "other", ["y"]), c("e", "arithmetic", ["z"])];
    expect(m2Queries([c("q1", "reentrancy", ["x"]), c("q2", "other", ["y"]), c("q3", "arithmetic", ["z"])], pool).map((q) => q.id)).toEqual(["q1"]);
    expect(gradeM2([c("q1", "reentrancy", ["x"])], pool, "s").result).toBe("insufficient");
  });
});

describe("APEX categories and Stage 5 Sentinel", () => {
  it("a violation is never a vulnerability without an independent reproduction", () => {
    const s = { contracts: [{ contract: "A", status: "explored" }, { contract: "B", status: "abstained_at_deployment" }, { contract: "C", status: "no_entry_points" }, { contract: "D", status: "explored" }, { contract: "E", status: "skipped_time_budget" }],
      explored: 2, deployable: 5, statements: { reached: 0, total: 0 }, entry_points: { completed: 0, total: 0 }, abstentions_by_feature: {}, abstentions: 0, suppressions: 0, reclassified: 0,
      violations: [{ contract: "A", function: "f", candidate: "x", family: "y", invariant: "z", path: [], fully_modelled: true }, { contract: "D", function: "g", candidate: "x", family: "y", invariant: "z", path: [], fully_modelled: true }] };
    const foundry = base(true).foundry!; foundry.leads[0]!.anchor = { contract: "D", function: "g", cls: "access-control" };
    expect(apexCategories(s, foundry).map((c) => c.category)).toEqual(["potential_invariant_violation", "could_not_deploy", "no_entry_point", "independently_reproduced", "insufficient_evidence"]);
  });
  it("Sentinel never makes anything promotable and rejects a failed grade", () => {
    const g = { experiment: "E-F5-REENT", hypothesis: "h", candidate: "T-REENT@1c", prereg_sha256: "s", result: "fail" as const, why: "x", figures: { positives: 4, supports_on_fixed: 0, positives_by_dataset: { a: 2, b: 2 } }, units: [], judged_by: ["labels"] };
    const r = review5(g, g, true); expect(r.promotable).toBe(false); expect(r.verdict).toBe("rejected");
    const ins = review5({ ...g, result: "insufficient", figures: { positives: 1, supports_on_fixed: 0, positives_by_dataset: { a: 1 } } }, null, true); expect(ins.verdict).toBe("insufficient evidence");
  });
});

describe("frozen records are unchanged", () => {
  it("the Stage 4 preregistration and its frozen files still hash as registered", () => { expect(prereg4Check().ok).toBe(true); });
  it("registry.ts, template-author.ts and derive.ts are byte-identical to the Stage 4 manifest", () => {
    const m = JSON.parse(readFileSync(new URL("./brain-cycle/prereg/stage4-experiments-1.frozen.json", import.meta.url), "utf8")) as { files: Record<string, string> };
    for (const f of ["apps/api/src/engine/reproduction/registry.ts", "apps/api/src/engine/reproduction/template-author.ts", "apps/api/src/engine/reproduction/derive.ts"]) {
      if (!m.files[f]) continue; expect(createHash("sha256").update(readFileSync(new URL(`../${f}`, import.meta.url))).digest("hex")).toBe(m.files[f]);
    }
  });
});
