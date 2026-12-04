import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { capabilityById, SLITHER_DETECTOR_CLASS, SLITHER_VERSION } from "../apps/api/src/engine/capabilities.js";
import { REGISTRY_SHA256, TEMPLATES } from "../apps/api/src/engine/reproduction/registry.js";
import { readToolsLock } from "../apps/api/src/engine/tools/tools-image.js";
import { RULE_CLASS } from "../apps/api/src/engine/weirdness/rules.js";
import { outcomeOf } from "../apps/api/src/library/classes.js";
import { sha256 } from "../apps/api/src/library/isolation.js";
import type { Entry, Part, StudyRecord } from "../apps/api/src/library/types.js";
import { applyFailures, buildCells, cellsText, checkCells, emptyRaw, engineCells, executedCell, libraryInputs, missingProvenance, rawText, readCells, sealCell, unmappedSlither, writeCells,
  type Cell, type CheckContext, type RawStore, type SlitherRawRun } from "./brain-cycle/cells.js";
import { ENGINE_IDS, ENGINE_REGISTRY, registryEntry } from "./brain-cycle/engines.js";
import { STRUCTURAL_LABEL, structuralRaised } from "./library/build.js";

const dir = mkdtempSync(join(tmpdir(), "brain-cycle-cells-")); afterAll(() => rmSync(dir, { recursive: true, force: true }));
const store = join(dir, "store"); const lock = readToolsLock();
const solc = lock.lock.artifacts.find((a) => a.name === "solc" && a.version === "0.8.33")! as unknown as { version: string; install: { sha256: string } };
const slitherTree = (lock.lock as unknown as { python_packages: { install: { tree_sha256: string } } }).python_packages.install.tree_sha256;
const TOOLS = [{ name: "slither", version: SLITHER_VERSION, sha256: slitherTree }, { name: "solc", version: solc.version, sha256: solc.install.sha256 }];

/** A small Library: two synthetic twin pairs from the repository, one entry whose fixed side does not compile, and one with no code at all. */
const present = (where: string, text: string): Part => { const p = join(store, where); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, text); return { status: "present", tier: "S", where, sha256: sha256(text), note: null }; };
const absent: Part = { status: "absent", tier: null, where: null, sha256: null, note: "none" };
const entry = (id: string, cls: string, vulnerable: Part, fixed: Part): Entry => ({ schema: "agentsmith-library-entry/1", id, source: "synthetic", title: id, class: cls, class_rule: "test", labels: [], provenance: { repository: "r", url: "u", licence: "MIT", commit: "c", path: "p", retrieved: "2026-12-04" },
  exposure: "test", partition: "synthetic", referenced_repositories: [], parts: { vulnerable_code: vulnerable, explanation: absent, reproduction: absent, fixed_code: fixed, why_fix_works: absent, engines: [], lesson: "l" }, pair: { status: "pair", note: "" }, canary: "x" }) as Entry;
const syn = (d: string, f: string) => readFileSync(join("library/synthetic", d, f), "utf8");
const ENTRIES: Entry[] = [
  entry("syn-a", "reentrancy", present("entries/syn-a/vulnerable.sol", syn("reentrancy-withdraw", "vulnerable.sol")), present("entries/syn-a/fixed.sol", syn("reentrancy-withdraw", "fixed.sol"))),
  entry("syn-b", "access-control", present("entries/syn-b/vulnerable.sol", syn("access-open-setter", "vulnerable.sol")), present("entries/syn-b/fixed.sol", "pragma solidity ^0.8.0; contract Broken {")),
  entry("dfhl-x", "access-control", absent, absent),
];
const BROKEN = sha256("pragma solidity ^0.8.0; contract Broken {");

/** A fixed stand-in for Slither: a reentrancy detector (mapped) and `timestamp` (not mapped) on every file that compiles. */
let slitherCalls = 0;
const fakeSlither: SlitherRawRun = async (files) => {
  slitherCalls++;
  const text = files[0]!.content.toString("utf8");
  if (sha256(text) === BROKEN) return { ok: false, code: "compile_failed", tools: TOOLS.slice(0, 1) };
  const out = JSON.stringify({ success: true, results: { detectors: [{ check: "reentrancy-eth" }, { check: "timestamp" }] } });
  return { ok: true, rawOutput: out, rawOutputSha256: sha256(out), args: [[files[0]!.path, "--solc", "<solc 0.8.33>", "--json", "-"]], detections: [{ check: "reentrancy-eth", bugClass: "reentrancy" }, { check: "timestamp", bugClass: null }],
    compilations: [{ solc: "0.8.33", outcome: "compiled" }], tools: TOOLS };
};
/** The study records the existing study would hold for the same Library (scripts/library/build.ts). */
function studyOf(entries: Entry[]): StudyRecord[] {
  const out: StudyRecord[] = [];
  for (const e of entries) for (const version of ["vulnerable", "fixed"] as const) {
    const part = version === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code; if (part.status !== "present") continue;
    const text = readFileSync(join(store, part.where!), "utf8"); const path = `contracts/${part.where!.split("/").slice(-2).join("_")}`;
    const s = structuralRaised(path, text);
    out.push({ id: `${e.id}/${version}/structural`, entry: e.id, version, engine: "structural", engine_version: STRUCTURAL_LABEL, status: s.status, raised: s.raised, outcome: s.status === "ran" ? outcomeOf("structural", e.class, version, s.raised) : null });
    const broken = sha256(text) === BROKEN;
    out.push({ id: `${e.id}/${version}/slither`, entry: e.id, version, engine: "slither", engine_version: "slither@0.11.3", status: broken ? "abstained: compile_failed" : "ran", raised: broken ? [] : ["reentrancy"], outcome: broken ? null : outcomeOf("slither", e.class, version, ["reentrancy"]) });
  }
  return out;
}
const RECORDS = studyOf(ENTRIES);
const build = (slither: { run: SlitherRawRun; lockSha256: string } | null = { run: fakeSlither, lockSha256: lock.sha256 }) => buildCells({ entries: ENTRIES, records: RECORDS, store, slither, foundry: null, log: () => {} });
const ctxOf = (raw: RawStore): CheckContext => ({ registry: ENGINE_REGISTRY, lock, inputFiles: libraryInputs(ENTRIES, store), raw });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("stage 2.2: the engine registry", () => {
  it("lists exactly the five engines, in order, each a view of the Brain's engine list", () => {
    expect(ENGINE_REGISTRY.map((e) => e.id)).toEqual(["structural", "slither", "weirdness", "apex", "foundry"]);
    expect(ENGINE_REGISTRY.map((e) => e.brain_engine)).toEqual([...ENGINE_IDS]);
  });
  it("claimed classes are copied from their definitions, unchanged", () => {
    expect(registryEntry("structural").classes).toEqual([...capabilityById("solidity-structural-specialists").classes]);
    expect(registryEntry("slither").classes).toEqual([...capabilityById("slither").classes]);
    expect(registryEntry("foundry").classes).toEqual([...new Set(Object.values(TEMPLATES).flatMap((t) => t.classes))].sort()); // the frozen templates' classes
    expect(registryEntry("weirdness").classes).toEqual([...new Set(Object.values(RULE_CLASS))].sort());
    expect(registryEntry("apex").classes).toEqual([]);
  });
  it("stage 3: all five execute; APEX is measurement only and Foundry's version carries the frozen templates' registry hash", () => {
    expect(ENGINE_REGISTRY.filter((e) => e.executes === "yes").map((e) => e.id)).toEqual(["structural", "slither", "weirdness", "apex", "foundry"]);
    expect(registryEntry("apex").applies_to).toMatch(/measurement only/); expect(registryEntry("foundry").version).toContain(REGISTRY_SHA256.slice(0, 12));
  });
  it("the Slither mapping is unchanged: detectors outside the map stay unmapped (they are counted, never mapped here)", () => {
    for (const d of ["timestamp", "calls-loop", "solc-version", "naming-convention"]) expect(SLITHER_DETECTOR_CLASS[d]).toBeUndefined();
    expect(SLITHER_DETECTOR_CLASS["reentrancy-eth"]).toBe("reentrancy");
  });
});

describe("stage 2.3 to 2.5: five-by-entry cells", async () => {
  const { cells, raw } = await build();
  it("every entry has at least one cell for every one of the five engines; none is missing", () => {
    for (const e of ENTRIES) for (const g of ENGINE_IDS) expect(cells.filter((c) => c.entry === e.id && c.engine === g).length, `${e.id}/${g}`).toBeGreaterThan(0);
    const versions = 4 /* stored versions */ + 1 /* the entry with none */;
    expect(cells.length).toBe(versions * 5);
    expect(new Set(cells.map((c) => c.id)).size).toBe(cells.length);
  });
  it("an entry without code is not_run:no_source for the engines that execute", () => {
    const x = cells.filter((c) => c.entry === "dfhl-x");
    expect(x.filter((c) => ["structural", "slither", "weirdness"].includes(c.engine)).every((c) => c.state === "not_run" && c.code === "no_source" && c.version === "none")).toBe(true);
  });
  it("APEX runs on every stored version, measurement only: fired or quiet, raw output kept, abstentions with their reason", () => {
    const a = cells.filter((c) => c.engine === "apex" && c.version !== "none");
    expect(a.length).toBe(4);
    for (const c of a) { expect(["ran", "abstained"]).toContain(c.state); expect(c.provenance.output.sha256).not.toBeNull(); expect(c.detail).toMatch(/\(unvalidated\)$/); }
    expect(a.filter((c) => c.state === "ran").every((c) => c.outcome === "fired" || c.outcome === "quiet")).toBe(true);
    expect(a.find((c) => c.id === "syn-b/fixed/apex")!.state).toBe("abstained"); // the fixed file does not parse: APEX explores nothing and says so
  });
  it("Foundry with no verified tools image: every cell with source is not_run:tools_image_unverified, nothing started", () => {
    for (const c of cells.filter((x) => x.engine === "foundry" && x.version !== "none")) { expect(c.state).toBe("not_run"); expect(c.code).toBe("tools_image_unverified"); expect(c.provenance.output.sha256).toBeNull(); }
  });
  it("Weirdness executes on every stored version that parses; its abstentions are its own", () => {
    const w = cells.filter((c) => c.engine === "weirdness" && c.version !== "none");
    expect(w.filter((c) => c.state === "ran").length).toBeGreaterThanOrEqual(4);
    for (const c of w) expect(["ran", "abstained", "not_run"]).toContain(c.state);
  });
  it("Slither abstains with its own code where the study did, and its outcome is the study record's", () => {
    const b = cells.find((c) => c.id === "syn-b/fixed/slither")!; expect(b.state).toBe("abstained"); expect(b.code).toBe("compile_failed");
    const a = cells.find((c) => c.id === "syn-a/vulnerable/slither")!; expect(a.state).toBe("ran"); expect(a.outcome).toBe(RECORDS.find((r) => r.id === a.id)!.outcome);
  });
  it("executed totals equal ran + abstained cells only", () => {
    for (const e of engineCells(cells, ENTRIES.length)) {
      const mine = cells.filter((c) => c.engine === e.engine);
      expect(e.ran + e.abstained + e.failed + e.not_applicable + e.not_run.reduce((s, x) => s + x.count, 0)).toBe(mine.length);
      expect(e.executed_entries).toBe(new Set(mine.filter(executedCell).map((c) => c.entry)).size);
    }
  });
  it("with an unverified tools image every Slither cell is not_run:tools_image_unverified, and Slither is never called", async () => {
    const before = slitherCalls; const records = RECORDS.map((r) => (r.engine === "slither" ? { ...r, status: "NOT RUN: tools image not verified", raised: [], outcome: null } : r));
    const r = await buildCells({ entries: ENTRIES, records, store, slither: null, foundry: null, log: () => {} });
    expect(r.cells.filter((c) => c.engine === "slither" && c.version !== "none").every((c) => c.state === "not_run" && c.code === "tools_image_unverified")).toBe(true);
    expect(slitherCalls).toBe(before);
  });
  it("raw output: Slither keeps every detector that fired, mapped or not; the unmapped ones are counted per class", () => {
    const h = cells.find((c) => c.id === "syn-a/vulnerable/slither")!.provenance.output.sha256!;
    expect(raw.slither.get(h)).toContain("timestamp");
    expect(unmappedSlither(cells, raw, (id) => ENTRIES.find((e) => e.id === id)!.class)).toEqual([{ class: "access-control", detectors: [{ check: "timestamp", versions: 1 }] }, { class: "reentrancy", detectors: [{ check: "timestamp", versions: 2 }] }]);
  });
  it("two builds give byte-identical cells and raw files (no clock in any record)", async () => {
    const again = await build();
    expect(cellsText(again.cells)).toBe(cellsText(cells));
    for (const e of ["structural", "slither", "weirdness"] as const) expect(rawText(e, again.raw)).toBe(rawText(e, raw));
    expect(cellsText(cells)).not.toMatch(/20\d\d-\d\d-\d\dT|durationMs|duration_ms|wall_ms/);
  });
  it("written, read back and checked: every cell passes", () => {
    const root = join(dir, "repo"); writeCells(root, cells, raw); const back = readCells(root);
    expect(cellsText(back.cells)).toBe(cellsText(cells)); expect(checkCells(back.cells, ctxOf(back.raw))).toEqual([]);
  });
});

describe("stage 2.6: provenance of every raw result (AM-3)", async () => {
  const { cells, raw } = await build();
  const ran = cells.find((c) => c.id === "syn-a/vulnerable/slither")!;
  const one = (c: Cell, r: RawStore = raw) => checkCells([c], ctxOf(r)).map((f) => f.check);
  it("a clean cell passes", () => expect(one(ran)).toEqual([]));
  it("a cell with a field missing is refused by the writer and reported as failed, never dropped", () => {
    for (const drop of ["engine", "tools", "input", "config", "outcome", "output"] as const) {
      const c = clone(ran) as Cell & Record<string, unknown>; delete (c.provenance as unknown as Record<string, unknown>)[drop];
      expect(missingProvenance(c.provenance).length, drop).toBeGreaterThan(0);
      const sealed = sealCell(c); expect(sealed.state).toBe("failed"); expect(sealed.code).toMatch(/^incomplete provenance/);
      expect(one(c)).toEqual(["missing field"]);
    }
  });
  it("an input hash that does not match the Library entry's files", () => {
    const c = clone(ran); c.provenance.input.files[0]!.sha256 = "0".repeat(64); expect(one(c)).toContain("input hash");
    const d = clone(ran); d.provenance.input.manifest_sha256 = "0".repeat(64); expect(one(d)).toContain("input hash");
  });
  it("an output hash that does not match the stored raw file", () => {
    const tampered = emptyRaw(); for (const [k, v] of raw.slither) tampered.slither.set(k, `${v} `); expect(one(ran, tampered)).toContain("output hash");
    const c = clone(ran); c.provenance.output.sha256 = "f".repeat(64); expect(one(c)).toContain("output hash");
  });
  it("an engine or tool version that does not match the registry or the tools lock", () => {
    const c = clone(ran); c.provenance.engine.version = "slither@0.11.2"; expect(one(c)).toContain("engine version");
    const d = clone(ran); d.provenance.tools[1]!.version = "0.8.99"; expect(one(d)).toContain("tool version");
    const e = clone(ran); e.provenance.tools[0]!.sha256 = "0".repeat(64); expect(one(e)).toContain("tool version");
    const f = clone(ran); f.provenance.tools_lock_sha256 = "0".repeat(64); expect(one(f)).toContain("tools lock");
  });
  it("a configuration whose hash does not match its stored text", () => {
    const c = clone(ran); c.provenance.config.text = c.provenance.config.text.replace("300000", "1"); expect(one(c)).toContain("config hash");
  });
  it("an outcome that contradicts the presence or absence of output", () => {
    const c = clone(ran); c.provenance.output.sha256 = null; expect(one(c)).toContain("outcome vs output");
    const nr = clone(cells.find((x) => x.engine === "foundry")!); nr.provenance.output.sha256 = ran.provenance.output.sha256; expect(one(nr)).toContain("outcome vs output");
    const o = clone(ran); o.provenance.outcome = "abstained:compile_failed"; expect(one(o)).toContain("outcome");
  });
  it("a failed check turns the cell to failed, kept and counted apart from executed", () => {
    const c = clone(ran); c.provenance.config.sha256 = "0".repeat(64);
    const all = applyFailures([...cells.filter((x) => x.id !== ran.id), c], checkCells([c], ctxOf(raw)));
    const f = all.find((x) => x.id === ran.id)!; expect(f.state).toBe("failed"); expect(f.code).toMatch(/config hash/);
    expect(all.length).toBe(cells.length);
    expect(engineCells(all, ENTRIES.length).find((e) => e.engine === "slither")!.failed).toBe(1);
    expect(f.provenance.outcome).toBe(`failed:${f.code}`);
    expect(checkCells([f], ctxOf(raw)).filter((x) => x.check === "outcome")).toEqual([]); // a failed cell still passes its own outcome check when read back
  });
});

describe("stage 2 and 3 boundaries (AM-4)", () => {
  const code = ["scripts/brain-cycle/cells.ts", "scripts/brain-cycle/engines.ts"].map((f) => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*\*)/.test(l)).join("\n")).join("\n");
  it("stage 2 code writes nothing to the hypothesis ledger, proposals or requests", () => {
    for (const bad of [/eval\/forge/, /ledger/i, /hypotheses?\.json/, /proposals\//, /requests\//]) expect(bad.test(code), String(bad)).toBe(false);
  });
  it("generated results go beside the state (the brain-cycle/state branch), never into the source tree", () => {
    const cycle = readFileSync("scripts/brain-cycle.ts", "utf8");
    expect(cycle).toMatch(/writeCells\(results,/); expect(cycle).not.toMatch(/writeCells\(ROOT/);
    expect(cycle).toContain('join(dirname(statePath), "engine-results")');
  });
  it("the cells start no process themselves: Foundry runs only through the injected runner (foundry.ts), APEX only through apex.ts", () => {
    for (const bad of [/forgeBin/, /run-template/, /computeApexShadow/, /spawn|execFile/]) expect(bad.test(code), String(bad)).toBe(false);
  });
});
