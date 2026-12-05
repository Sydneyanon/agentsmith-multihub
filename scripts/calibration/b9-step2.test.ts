import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CANDIDATE, CLASS, precision, preregPinned, relabel, smartbugsOtherText, spread, verdict, type Entry } from "./b9-step2.js";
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
  it("verdict: VOID with no relabel, FAIL below the 50% bound, PASS (development) otherwise, noisy above +10 points", () => {
    const set = (detected: number, rate: number | null) => ({ recall: { n: 3, detected, at_location: 0, labelled: 0, entries: [] }, fixed: { analysed: 10, flagged: 0, rate, entries: [] } });
    const inc = { library: set(0, 0), mutation: set(0, 0.1) };
    expect(verdict(0, inc, inc, { marked: 0, of_class: 0, share: null, by_class: {} }).verdict).toBe("VOID");
    expect(verdict(3, inc, { library: set(1, 0), mutation: set(0, 0.1) }, { marked: 3, of_class: 1, share: 1 / 3, by_class: {} })).toMatchObject({ verdict: "FAIL", noisy: false });
    expect(verdict(3, inc, { library: set(0, 0), mutation: set(0, 0.1) }, { marked: 2, of_class: 2, share: 1, by_class: {} }).verdict).toBe("FAIL");
    expect(verdict(3, inc, { library: set(2, 0), mutation: set(0, 0.25) }, { marked: 2, of_class: 2, share: 1, by_class: {} })).toMatchObject({ verdict: "PASS (development)", noisy: true });
    expect(verdict(3, inc, { library: set(2, 0), mutation: set(0, 0.2) }, { marked: 4, of_class: 2, share: 0.5, by_class: {} })).toMatchObject({ verdict: "PASS (development)", noisy: false });
  });
});

describe("B9 step 2 preregistration gate", () => {
  it("refuses unless step2-prereg.json pins the current sha256 of step2-prereg.md", () => {
    const root = mkdtempSync(join(tmpdir(), "b9s2-")); const dir = join(root, "eval/brief/B9"); mkdirSync(dir, { recursive: true });
    expect(preregPinned(root)).toBe(false);
    writeFileSync(join(dir, "step2-prereg.md"), "draft");
    writeFileSync(join(dir, "step2-prereg.json"), JSON.stringify({ files: { "eval/brief/B9/step2-prereg.md": "0".repeat(64) } }));
    expect(preregPinned(root)).toBe(false);
    writeFileSync(join(dir, "step2-prereg.json"), JSON.stringify({ files: { "eval/brief/B9/step2-prereg.md": createHash("sha256").update("draft").digest("hex") } }));
    expect(preregPinned(root)).toBe(true);
  });
  it("the real draft is not pinned yet", () => { expect(preregPinned(fileURLToPath(new URL("../..", import.meta.url)))).toBe(false); });
});
