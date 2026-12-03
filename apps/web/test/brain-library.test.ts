// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { brainBody, type Brain, type Forge } from "../src/view-brain.js";
import { isLibrary, libraryPanel, understandingLines, type Library } from "../src/view-library.js";

const fixture = <T,>(f: string): T => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", f), "utf8")) as T;
const LIB = fixture<Library>("library.json"); // kept equal to GET /v1/brain/library by apps/api/src/library/library.test.ts

describe("Brain tab: what it doesn't understand yet (the library's understanding map)", () => {
  it("the live record is a library record", () => { expect(isLibrary(LIB)).toBe(true); expect(isLibrary({})).toBe(false); });
  it("plain lines: counts of real and practice pairs, and practice pairs never count as real", () => {
    const t = understandingLines(LIB).textContent ?? "";
    expect(t).toContain("What it doesn't understand yet.");
    expect(t).toContain(`Real before-and-after examples: ${LIB.summary.real_pairs}.`);
    expect(t).toContain("they never count as real");
    if (LIB.map.every((r) => r.level === "insufficient evidence")) expect(t).toContain("It cannot yet judge any kind of bug");
    expect(t).not.toMatch(/\bunderstands\b|\bscore\b/i);
  });
  it("the records: one row per class with its derived level, the proposals with READY or NOT READY, the sources", () => {
    const el = libraryPanel(LIB); const t = el.textContent ?? "";
    expect(el.querySelectorAll("tbody tr").length).toBe(LIB.map.length);
    for (const r of LIB.map) expect(el.querySelector(`tr[data-class="${r.class}"]`)!.textContent).toContain(r.level);
    for (const p of LIB.proposals) expect(t).toContain(p.id);
    expect(t).toMatch(/READY TO BUILD|NOT READY/);
    expect(t).toContain("smartbugs/smartbugs-curated"); expect(t).toContain("sunweb3sec/defihacklabs");
    expect(libraryPanel(null).textContent).toContain("not available");
  });
  it("on the page it sits in \"How it's getting better\": lines up front, the map behind \"Show the records\"", () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const b = fixture<Brain>("brain.json"); const f = fixture<Forge>("forge.json");
    const better = brainBody(b, null, { engines: null, autopilot: null, forge: f, library: LIB }).querySelector("#bn-better")!;
    expect(better.querySelector(".bn-understanding")!.textContent).toContain("What it doesn't understand yet");
    expect(better.querySelector("details .bn-library")).not.toBeNull();
    expect(better.textContent).toContain(`phase 1: ${LIB.summary.entries} entries`);
    const without = brainBody(b, null, { engines: null, autopilot: null, forge: f }).querySelector("#bn-better")!;
    expect(without.querySelector(".bn-understanding")).toBeNull(); expect(without.textContent).toContain("not available from this release");
  });
});
