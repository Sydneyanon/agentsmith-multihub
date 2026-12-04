import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REGISTRY_SHA256 } from "../apps/api/src/engine/reproduction/registry.js";
import type { TemplateRun } from "../apps/api/src/engine/reproduction/run-template.js";
import { readToolsLock } from "../apps/api/src/engine/tools/tools-image.js";
import { sha256 } from "../apps/api/src/library/isolation.js";
import type { Entry, Part, StudyRecord } from "../apps/api/src/library/types.js";
import { outcomeOf } from "../apps/api/src/library/classes.js";
import { apexRaw } from "./brain-cycle/apex.js";
import { buildCells, cellsText, checkCells, libraryInputs, rawText, type Tool } from "./brain-cycle/cells.js";
import { ENGINE_REGISTRY } from "./brain-cycle/engines.js";
import { anchorsOf, apexLeads, foundryCellOf, slitherLeads, stableRun, structuralLeads, templateClass, verdictOf, type FoundryRecord, type FoundryRunner } from "./brain-cycle/foundry.js";
import { STRUCTURAL_LABEL, structuralRaised } from "./library/build.js";

const dir = mkdtempSync(join(tmpdir(), "brain-cycle-foundry-")); afterAll(() => rmSync(dir, { recursive: true, force: true }));
const lock = readToolsLock();
const art = (name: string, version?: string) => lock.lock.artifacts.find((a) => a.name === name && (!version || a.version === version))!;
const toolOf = (name: string, version?: string): Tool => { const a = art(name, version); return { name, version: a.version, sha256: (a.install.sha256 ?? a.install.tree_sha256)! }; };

/** a TemplateRun as runTemplateReproduction returns it, with forge output carrying timings */
function fakeRun(all: Partial<TemplateRun> & { outcome?: "supports" | "weakens" | "inconclusive"; obs?: Record<string, boolean | null>; ms?: number }): TemplateRun {
  const { outcome: _o, obs: _b, ms: _m, ...rest } = all; const over = all;
  const raw = JSON.stringify({ "test/Repro.t.sol:R": { duration: `${over.ms ?? 1}ms`, test_results: { "test_x_yes()": { status: "Success", duration: `${over.ms ?? 1}µs`, kind: { Unit: { gas: 1 } } } } } });
  return { status: "derived", derived: { outcome: over.outcome ?? "supports", code: "oracle_fired", effectTier: "control", observations: over.obs ?? { deployed: true } },
    author: { id: "template-reproducer", version: "1", analysis_family: "template-rules", template: "T-AC-ROLE@1", registry_sha256: REGISTRY_SHA256, preregistration_digest: "d", facts_used: {}, test_sha256: "t" },
    compile: { solc: "0.8.33", solcSha256: toolOf("solc", "0.8.33").sha256, sourceSha256: "s", stdoutSha256: "o", args: [], exitCode: 0, failedAttempts: [], bytecode_sha256: "b" },
    forge: { version: "1.5.1", manifest: [], verified: true, runs: [0, 1].map(() => ({ raw_output_sha256: sha256(raw), duration_ms: over.ms ?? 1, exit_code: 0, stderr_tail: "", results: [] })) },
    test: { path: "test/Repro.t.sol", content: "contract R {}" }, rawOutputs: [raw, raw], ...rest };
}

describe("stage 3B: leads", () => {
  it("Structural findings, mapped Slither detectors and APEX violations become anchors; unmapped detectors never do", () => {
    const st = structuralLeads(JSON.stringify({ findings: [{ class: "access-control", contract: "T", function: "setOwner", line: 8 }, { class: "reentrancy", contract: "T", function: "w", line: 9 }] }));
    const sl = slitherLeads(JSON.stringify({ results: { detectors: [
      { check: "unprotected-upgrade", elements: [{ type: "function", name: "setOwner", type_specific_fields: { parent: { name: "T" } } }] },
      { check: "timestamp", elements: [{ type: "function", name: "x", type_specific_fields: { parent: { name: "T" } } }] }] } }));
    const ap = apexLeads([{ contract: "T", function: "sweep", candidate: "actor-value:attacker-net<=0" }]);
    expect(sl.map((l) => l.engine_class)).toEqual(["access-control"]);
    const { anchors, unrunnable } = anchorsOf([...st, ...sl, ...ap]);
    expect(anchors.map((a) => `${a.contract}.${a.function}:${a.cls}:${[...new Set(a.leads.map((l) => l.source))].join("+")}`)).toEqual(["T.setOwner:access-control:structural+slither", "T.sweep:access-control:apex"]);
    expect(unrunnable).toEqual([{ source: "structural", contract: "T", function: "w", engine_class: "reentrancy", reason: "no frozen template for class reentrancy" }]);
  });
  it("template classes are the frozen templates' (arithmetic reproduces under integer-overflow); nothing else has one", () => {
    expect(templateClass("access-control")).toBe("access-control"); expect(templateClass("unchecked-call")).toBe("unchecked-call"); expect(templateClass("arithmetic")).toBe("integer-overflow");
    for (const c of ["reentrancy", "delegatecall", "tx-origin", "weak-randomness"]) expect(templateClass(c)).toBeNull();
  });
});

describe("stage 3B: verdicts", () => {
  it("a Structural or Slither lead takes the frozen derivation's outcome; an APEX-only lead is judged by O-PROFIT-NET@1, a measurement", () => {
    const st = [{ source: "structural" as const, contract: "T", function: "f", engine_class: "access-control", note: "" }];
    const ap = [{ source: "apex" as const, contract: "T", function: "f", engine_class: "apex-value", note: "" }];
    expect(verdictOf({ leads: st }, stableRun(fakeRun({ outcome: "weakens" }))).verdict).toBe("weakens");
    const profit = stableRun(fakeRun({ outcome: "inconclusive", obs: { deployed: true, mech: true, profit: true } }));
    expect(verdictOf({ leads: ap }, profit)).toMatchObject({ verdict: "supports", apex_profit: { fired: true } });
    expect(verdictOf({ leads: ap }, profit).code).toMatch(/measurement/);
    const rejected = stableRun(fakeRun({ obs: { deployed: true, mech: false, profit: false } }));
    expect(verdictOf({ leads: ap }, rejected).verdict).toBe("weakens");
    expect(verdictOf({ leads: st }, stableRun(fakeRun({ status: "abstained", derived: null, abstention: { code: "unsupported_by_model", reason: "r" } })))).toMatchObject({ verdict: "abstained", code: "unsupported_by_model" });
    expect(verdictOf({ leads: st }, stableRun(fakeRun({ status: "tool_failed", derived: null, failure: { code: "timeout", detail: "d" } })))).toMatchObject({ verdict: "tool_failed", code: "timeout" });
  });
  it("the cell: not_applicable with no runnable lead, abstained when no anchor executed, otherwise ran with the strongest verdict", () => {
    const rec = (verdicts: string[]): FoundryRecord => ({ schema: "agentsmith-brain-cycle-foundry/1", unrunnable: [], leads: verdicts.map((v) => ({ verdict: v, code: v === "abstained" ? "unsupported_by_model" : "c" })) as unknown as FoundryRecord["leads"] });
    expect(foundryCellOf(rec([])).state).toBe("not_applicable");
    expect(foundryCellOf(rec(["abstained"]))).toMatchObject({ state: "abstained", code: "unsupported_by_model" });
    expect(foundryCellOf(rec(["inconclusive", "weakens"]))).toMatchObject({ state: "ran", outcome: "weakens" });
    expect(foundryCellOf(rec(["weakens", "supports", "abstained"]))).toMatchObject({ state: "ran", outcome: "supports" });
  });
  it("forge's timings are dropped, so two runs that differ only in time give the same bytes", () => {
    expect(JSON.stringify(stableRun(fakeRun({ ms: 3 })))).toBe(JSON.stringify(stableRun(fakeRun({ ms: 97 }))));
    expect(JSON.stringify(stableRun(fakeRun({ ms: 3 })))).not.toMatch(/duration/);
  });
});

describe("stage 3B: Foundry cells in the cycle (stand-in forge)", async () => {
  const store = join(dir, "store");
  const present = (where: string, text: string): Part => { const p = join(store, where); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); return { status: "present", tier: "S", where, sha256: sha256(text), note: null }; };
  const absent: Part = { status: "absent", tier: null, where: null, sha256: null, note: "none" };
  const syn = (d: string, f: string) => readFileSync(join("library/synthetic", d, f), "utf8");
  const entry = (id: string, cls: string, v: Part, f: Part): Entry => ({ schema: "agentsmith-library-entry/1", id, source: "synthetic", title: id, class: cls, class_rule: "test", labels: [], provenance: { repository: "r", url: "u", licence: "MIT", commit: "c", path: "p", retrieved: "2026-12-04" },
    exposure: "test", partition: "synthetic", referenced_repositories: [], parts: { vulnerable_code: v, explanation: absent, reproduction: absent, fixed_code: f, why_fix_works: absent, engines: [], lesson: "l" }, pair: { status: "pair", note: "" }, canary: "x" }) as Entry;
  const ENTRIES = [entry("syn-u", "unchecked-call", present("entries/syn-u/vulnerable.sol", syn("unchecked-send", "vulnerable.sol")), present("entries/syn-u/fixed.sol", syn("unchecked-send", "fixed.sol")))];
  const records: StudyRecord[] = ENTRIES.flatMap((e) => (["vulnerable", "fixed"] as const).flatMap((version) => {
    const part = version === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code; const text = readFileSync(join(store, part.where!), "utf8");
    const s = structuralRaised(`contracts/${part.where!.split("/").slice(-2).join("_")}`, text);
    return [{ id: `${e.id}/${version}/structural`, entry: e.id, version, engine: "structural", engine_version: STRUCTURAL_LABEL, status: s.status, raised: s.raised, outcome: s.status === "ran" ? outcomeOf("structural", e.class, version, s.raised) : null },
      { id: `${e.id}/${version}/slither`, entry: e.id, version, engine: "slither", engine_version: "x", status: "NOT RUN: test", raised: [], outcome: null }] as StudyRecord[];
  }));
  const calls: string[] = [];
  const run: FoundryRunner = async (i) => { calls.push(`${i.anchor.contract}.${i.anchor.function}:${i.cls}:${i.files[0]!.content.toString().includes("require(") ? "fixed" : "vulnerable"}`); return fakeRun({ outcome: calls.length % 2 ? "supports" : "weakens", ms: calls.length }); };
  const foundry = { run, lockSha256: lock.sha256, tools: [toolOf("forge"), toolOf("forge-std")], solc: (v: string) => toolOf("solc", v) };
  const a = await buildCells({ entries: ENTRIES, records, store, slither: null, foundry, log: () => {} });
  const firstCalls = [...calls];
  const b = await buildCells({ entries: ENTRIES, records, store, slither: null, foundry, log: () => {} });

  it("each anchor runs once on the vulnerable version and again on the fixed twin; a rerun comes from the cache", () => {
    expect(firstCalls.some((c) => c.endsWith(":vulnerable"))).toBe(true);
    expect(firstCalls.filter((c) => c.endsWith(":fixed")).map((c) => c.replace(/:fixed$/, ""))).toEqual(expect.arrayContaining(firstCalls.filter((c) => c.endsWith(":vulnerable")).map((c) => c.replace(/:vulnerable$/, ""))));
    expect(calls.length).toBe(firstCalls.length);
  });
  it("cells carry forge, forge-std and the solc used, all from the lock, and pass every provenance check", () => {
    const f = a.cells.filter((c) => c.engine === "foundry");
    expect(f.map((c) => c.state)).toEqual(["ran", "ran"]);
    expect(f[0]!.provenance.tools.map((t) => t.name).sort()).toEqual(["forge", "forge-std", "solc"]);
    expect(checkCells(a.cells, { registry: ENGINE_REGISTRY, lock, inputFiles: libraryInputs(ENTRIES, store), raw: a.raw })).toEqual([]);
    const fixed = JSON.parse(a.raw.foundry.get(f[1]!.provenance.output.sha256!)!) as FoundryRecord;
    expect(fixed.leads.some((l) => l.origin === "twin" || l.origin === "own+twin")).toBe(true);
  });
  it("a tool that is not Foundry's, or not in the lock, fails the check", () => {
    const c = a.cells.find((x) => x.engine === "foundry")!;
    const bad = [{ ...c, provenance: { ...c.provenance, tools: [...c.provenance.tools, { name: "slither", version: "0.11.3", sha256: "x" }] } }, { ...c, provenance: { ...c.provenance, tools: [{ ...toolOf("forge"), sha256: "0".repeat(64) }] } }];
    expect(checkCells(bad, { registry: ENGINE_REGISTRY, lock, inputFiles: libraryInputs(ENTRIES, store), raw: a.raw }).map((x) => x.check)).toEqual(["tool version", "tool version"]);
  });
  it("two cycles give byte-identical cells and raw files", () => {
    expect(cellsText(b.cells)).toBe(cellsText(a.cells));
    for (const e of ["apex", "foundry"] as const) expect(rawText(e, b.raw)).toBe(rawText(e, a.raw));
  });
});

describe("stage 3A: APEX determinism", () => {
  it("every synthetic version gives the same raw bytes twice", () => {
    for (const d of ["unchecked-send", "access-open-setter", "reentrancy-withdraw"]) for (const v of ["vulnerable", "fixed"]) {
      const t = syn2(d, v); const x = apexRaw("x.sol", t); const y = apexRaw("x.sol", t);
      expect(x.state).not.toBe("failed"); if (x.state !== "failed" && y.state !== "failed") expect(x.raw).toBe(y.raw);
    }
  });
});
const syn2 = (d: string, v: string) => readFileSync(join("library/synthetic", d, `${v}.sol`), "utf8");
