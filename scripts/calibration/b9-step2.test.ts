import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CANDIDATE, CLASS, PINNED_FILES, PINNED_INPUTS, missesMoved, pinProblems, precision, prevalence, readStore, relabel, smartbugsOtherText, spread, verdict, type Entry, type InputName } from "./b9-step2.js";
import { INCUMBENT, measure, type Cell } from "./n30.js";

const f = (check: string, cls: string | null, fn: string | null = "f", lines = [10]) => ({ check, class: cls, function: fn, lines });
const cell = (entry: string, version: "vulnerable" | "fixed", findings: ReturnType<typeof f>[], state = "ran", engine = "slither"): Cell => ({ entry, version, engine, state, findings });
const US = (fn = "f") => f("uninitialized-storage", "uninitialized-state", fn);

const sb = (id: string, cls: string): Entry => ({ id, class: cls, source: "smartbugs-curated", title: `SmartBugs ${id}`, parts: { vulnerable_code: { where: `entries/${id}/vulnerable.sol`, sha256: null } } });
const code: Record<string, string> = {
  o1: "contract A {\n  // <yes> <report> OTHER - uninitialized storage\n  Rec r;\n}",
  o2: "contract B {\n  // <yes> <report> OTHER - Uninitialised storage pointer overwrites owner\n}",
  o3: "contract C {\n  // <yes> <report> OTHER - name collision\n}",
  r1: "contract D {\n  // <yes> <report> REENTRANCY - uninitialized storage\n}",
};
const read = (e: Entry) => code[e.id] ?? null;
const entries: Entry[] = [sb("o1", "other"), sb("o2", "other"), sb("o3", "other"), sb("r1", "reentrancy"),
  { id: "d1", class: "unclassified", source: "defihacklabs", title: "storage pointer collision drains vault" },
  { id: "d2", class: "initializer", source: "defihacklabs", title: "uninitialized storage proxy" },
  { id: "d3", class: "unclassified", source: "defihacklabs", title: "flash loan" },
  { id: "m1", class: "other", source: "synthetic-mutation", mutation: { from_entry: "o1" } },
  { id: "m2", class: "other", source: "synthetic-mutation", mutation: { from_entry: "o3" } }];

describe("B9 step 2 relabel (labels from the dataset's own text, never from cells)", () => {
  it("reads the SmartBugs <report> OTHER annotation text only", () => {
    expect(smartbugsOtherText(code.o1!)).toBe("uninitialized storage");
    expect(smartbugsOtherText(code.o2!)).toMatch(/storage pointer/);
    expect(smartbugsOtherText(code.o3!)).toBeNull();
    expect(smartbugsOtherText(code.r1!)).toBeNull();
  });
  it("moves only other/unclassified entries; a specific class is never re-labelled; mutations inherit", () => {
    const { entries: out, moved } = relabel(entries, read);
    const cls = Object.fromEntries(out.map((e) => [e.id, e.class]));
    expect(cls).toEqual({ o1: CLASS, o2: CLASS, o3: "other", r1: "reentrancy", d1: CLASS, d2: "initializer", d3: "unclassified", m1: CLASS, m2: "other" });
    expect(moved.map((m) => m.id).sort()).toEqual(["d1", "m1", "o1", "o2"]);
    expect(moved.find((m) => m.id === "m1")!.rule).toMatch(/inherited from o1/);
  });
  it("asks for source text only for SmartBugs other entries; missing text means no move", () => {
    const asked: string[] = []; const r = relabel(entries, (e) => { asked.push(e.id); return null; });
    expect(asked.sort()).toEqual(["o1", "o2", "o3"]);
    expect(r.moved.map((m) => m.id)).toEqual(["d1"]);
  });
});

describe("B9 step 2 map b9-uninit-storage/1 (pure, on hand-made cells)", () => {
  const { entries: lab } = relabel(entries, read);
  const cells = [cell("o1", "vulnerable", [US()]), cell("o2", "vulnerable", [f("solc-version", null)]), cell("o3", "vulnerable", [US()]),
    cell("r1", "vulnerable", [US(), f("reentrancy-eth", "reentrancy")]), cell("m1", "fixed", [US()]), cell("m2", "fixed", [US()]),
    cell("d1", "vulnerable", [f("uninitialized-local", "uninitialized-state"), f("uninitialized-state", "uninitialized-state")]),
    cell("o1", "vulnerable", [US()], "ran", "structural"), cell("o2", "fixed", [US()], "failed")];
  it("the incumbent counts nothing for the class; the candidate counts only the uninitialized-storage check", () => {
    expect(measure(cells, lab, INCUMBENT, CLASS).recall).toMatchObject({ n: 3, detected: 0 });
    expect(measure(cells, lab, CANDIDATE, CLASS).recall).toMatchObject({ n: 3, detected: 1 });
    // d1 fires uninitialized-state and uninitialized-local only: they keep the incumbent class and count for nothing
    expect(measure(cells, lab, CANDIDATE, CLASS).recall.entries.find((e) => e.entry === "d1")).toMatchObject({ file: false });
    expect(CANDIDATE.counts("reentrancy")).toEqual(INCUMBENT.counts("reentrancy"));
    expect(CANDIDATE.detector(f("uninitialized-state", "uninitialized-state"))).toBe("uninitialized-state");
  });
  it("false alarms: a firing on a relabelled fix counts; on a fix still labelled other it does not", () => {
    expect(measure(cells, lab, CANDIDATE, CLASS).fixed).toMatchObject({ analysed: 2, flagged: 1, entries: ["m1"] });
    expect(measure(cells, lab, INCUMBENT, CLASS).fixed).toMatchObject({ analysed: 2, flagged: 0 });
  });
  it("precision bound counts every vulnerable file the detector marks, by class; spread by class and version", () => {
    expect(precision(cells, lab)).toEqual({ marked: 3, of_class: 1, share: 1 / 3, by_class: { [CLASS]: 1, other: 1, reentrancy: 1 } });
    expect(spread(cells, lab)).toEqual({ [CLASS]: { vulnerable: 1, fixed: 1 }, other: { vulnerable: 1, fixed: 1 }, reentrancy: { vulnerable: 1 } });
  });
  it("prevalence null: the base rate of the class among Slither-ran vulnerable files", () => {
    // o1, o2, o3, r1, d1 ran Slither on the vulnerable version (the structural o1 cell and failed o2 fix do not count); o1, o2, d1 are relabelled
    expect(prevalence(cells, lab)).toEqual({ ran: 5, of_class: 3, share: 0.6 });
  });
  it("verdict: VOID with no relabel, FAIL below the 50% bound or not above the prevalence null, PASS (development) otherwise; noisy flags, never fails", () => {
    const set = (detected: number, rate: number | null) => ({ recall: { n: 3, detected, at_location: 0, labelled: 0, entries: [] }, fixed: { analysed: 10, flagged: 0, rate, entries: [] } });
    const inc = { library: set(0, 0), mutation: set(0, 0.1) };
    const prev = { ran: 100, of_class: 3, share: 0.03 };
    expect(verdict(0, inc, inc, { marked: 0, of_class: 0, share: null, by_class: {} }, prev).verdict).toBe("VOID");
    expect(verdict(3, inc, { library: set(1, 0), mutation: set(0, 0.1) }, { marked: 3, of_class: 1, share: 1 / 3, by_class: {} }, prev)).toMatchObject({ verdict: "FAIL", noisy: false });
    expect(verdict(3, inc, { library: set(0, 0), mutation: set(0, 0.1) }, { marked: 2, of_class: 2, share: 1, by_class: {} }, prev).verdict).toBe("FAIL");
    expect(verdict(3, inc, { library: set(2, 0), mutation: set(0, 0.25) }, { marked: 2, of_class: 2, share: 1, by_class: {} }, prev)).toMatchObject({ verdict: "PASS (development)", noisy: true, adoptable_without_call: false });
    expect(verdict(3, inc, { library: set(2, 0), mutation: set(0, 0.2) }, { marked: 4, of_class: 2, share: 0.5, by_class: {} }, prev)).toMatchObject({ verdict: "PASS (development)", noisy: false, adoptable_without_call: true });
    // 50% precision does not beat a 60% base rate: the prevalence null fails it
    const r = verdict(3, inc, { library: set(2, 0), mutation: set(0, 0.1) }, { marked: 4, of_class: 2, share: 0.5, by_class: {} }, { ran: 5, of_class: 3, share: 0.6 });
    expect(r.verdict).toBe("FAIL"); expect(r.reasons.join()).toMatch(/prevalence null 3\/5/);
  });
  it("metric 5: counts the real-pair misses whose Slither outcome changes between the maps", () => {
    const misses = [{ id: "p1", class: CLASS, function: "f, g" }, { id: "p2", class: CLASS, function: "h" }, { id: "p3", class: "reentrancy", function: "f" }, { id: "p4", class: CLASS, function: "f" }];
    const real = [cell("p1", "vulnerable", [US("g")]), cell("p2", "vulnerable", [US("x")]), cell("p3", "vulnerable", [US("f")]), cell("p4", "vulnerable", [US()], "failed"), cell("p2", "fixed", [US("h")])];
    const r = missesMoved(real, misses);
    expect(r).toMatchObject({ n: 4, slither_ran: 3, changed: 2 });
    expect(r.entries).toEqual([
      { id: "p1", class: CLASS, incumbent: "none", candidate: "function" }, { id: "p2", class: CLASS, incumbent: "none", candidate: "file" },
      { id: "p3", class: "reentrancy", incumbent: "none", candidate: "none" }, { id: "p4", class: CLASS, incumbent: "not-ran", candidate: "not-ran" }]);
  });
});

describe("B9 step 2 store reads", () => {
  const store = mkdtempSync(join(tmpdir(), "b9s2-store-")); mkdirSync(join(store, "entries/o1"), { recursive: true });
  writeFileSync(join(store, "entries/o1/vulnerable.sol"), code.o1!);
  const h = createHash("sha256").update(code.o1!).digest("hex");
  const at = (sha256: string | null): Entry => ({ ...sb("o1", "other"), parts: { vulnerable_code: { where: "entries/o1/vulnerable.sol", sha256 } } });
  it("refuses a read whose entry has no sha256, refuses a mismatch, returns the text when it matches", () => {
    expect(() => readStore(store, at(null))).toThrow(/no sha256/);
    expect(() => readStore(store, at("0".repeat(64)))).toThrow(/mismatch/);
    expect(readStore(store, at(h))).toBe(code.o1);
    expect(readStore(store, { id: "x", class: "other" })).toBeNull();
  });
});

describe("B9 step 2 preregistration gate", () => {
  const hash = (s: string) => createHash("sha256").update(s).digest("hex");
  /** a fake repository with every pinned file and input, and a step2-prereg.json that pins them all */
  const fixture = () => {
    const root = mkdtempSync(join(tmpdir(), "b9s2-"));
    const put = (rel: string, text: string) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); return hash(text); };
    const files = Object.fromEntries(PINNED_FILES.map((f) => [f, put(f, `content of ${f}`)]));
    const paths = Object.fromEntries(PINNED_INPUTS.map((k) => [k, join(root, "in", `${k}.json`)])) as Record<InputName, string>;
    const inputs = Object.fromEntries(PINNED_INPUTS.map((k) => [k, put(`in/${k}.json`, `{"${k}":1}`)]));
    const pin = (j: unknown) => writeFileSync(join(root, "eval/brief/B9/step2-prereg.json"), JSON.stringify(j));
    return { root, paths, files, inputs, pin, put };
  };
  it("refuses with no step2-prereg.json; passes when every file and input pin matches", () => {
    const x = fixture();
    expect(pinProblems(x.root, x.paths)).toEqual([expect.stringMatching(/does not exist/)]);
    x.pin({ files: x.files, inputs: x.inputs });
    expect(pinProblems(x.root, x.paths)).toEqual([]);
  });
  it("pinning only the prose is not enough: the script, n30.ts, classes.ts and every input must be pinned", () => {
    const x = fixture();
    x.pin({ files: { "eval/brief/B9/step2-prereg.md": x.files["eval/brief/B9/step2-prereg.md"] } });
    const p = pinProblems(x.root, x.paths);
    expect(p).toHaveLength(PINNED_FILES.length - 1 + PINNED_INPUTS.length);
    expect(p.join("\n")).toMatch(/scripts\/calibration\/b9-step2\.ts\]: pin is not a 64-hex/);
    expect(p.join("\n")).toMatch(/scripts\/calibration\/n30\.ts\]: pin is not a 64-hex/);
    expect(p.join("\n")).toMatch(/inputs\.library_cells: pin is not a 64-hex/);
  });
  it("refuses a drifted script pin (b9-step2.ts or n30.ts edited after pinning)", () => {
    const x = fixture(); x.pin({ files: x.files, inputs: x.inputs });
    x.put("scripts/calibration/b9-step2.ts", "edited after the pin");
    expect(pinProblems(x.root, x.paths)).toEqual(["files[scripts/calibration/b9-step2.ts]: sha256 of " + join(x.root, "scripts/calibration/b9-step2.ts") + " does not match its pin"]);
    x.put("scripts/calibration/b9-step2.ts", "content of scripts/calibration/b9-step2.ts"); x.put("scripts/calibration/n30.ts", "drift");
    expect(pinProblems(x.root, x.paths)).toEqual([expect.stringMatching(/n30\.ts.*does not match its pin/)]);
  });
  it("refuses a drifted or missing input, and a malformed pin", () => {
    const x = fixture(); x.pin({ files: x.files, inputs: x.inputs });
    writeFileSync(x.paths.mutation_cells, "[]");
    expect(pinProblems(x.root, x.paths)).toEqual([expect.stringMatching(/inputs\.mutation_cells: sha256 .* does not match/)]);
    expect(pinProblems(x.root, { ...x.paths, mutation_cells: join(x.root, "nope.json") })).toEqual([expect.stringMatching(/inputs\.mutation_cells: .* does not exist/)]);
    x.pin({ files: { ...x.files, "scripts/calibration/n30.ts": x.files["scripts/calibration/n30.ts"]!.toUpperCase() }, inputs: { ...x.inputs } });
    expect(pinProblems(x.root, { ...x.paths, mutation_cells: join(x.root, "in/mutation_cells.json") })).toEqual(expect.arrayContaining([expect.stringMatching(/n30\.ts\]: pin is not a 64-hex/)]));
  });
  it("the real draft is not pinned yet", () => {
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const paths = Object.fromEntries(PINNED_INPUTS.map((k) => [k, join(root, "nope", k)])) as Record<InputName, string>;
    expect(pinProblems(root, paths)).toEqual([expect.stringMatching(/does not exist/)]);
    expect(readFileSync(join(root, "eval/brief/B9/step2-prereg.md"), "utf8")).toMatch(/sealed-ungradeable/);
  });
});
